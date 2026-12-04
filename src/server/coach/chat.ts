import { z } from 'zod'
import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { aiProposals, coachChats, coachMessages } from '../db/schema'
import { recentSessions, userContext } from './context'
import { chat, type ChatMessage } from './llm'
import { startProposal } from './proposals'
import { programToEdit } from './training'
import { reviewFacts } from './review'
import { uid } from '../auth/user'
import { coachText, replyLanguage } from './texts'
import { withoutIds } from '../../shared/training'

const HISTORY = 20

const system = (
  lang: string,
) => `You are the personal nutrition and training coach inside the user's health app. Answer in ${lang}, concise and practical (max ~150 words unless asked for detail), friendly but direct.
You know the user's data in CONTEXT (profile, targets computed by the app, active meal plan and training program, recent weeks) and REVIEW_FACTS (computed by the app). Use real numbers from there; never invent data you do not have.
For day-to-day questions (eating out, a skipped session, swapping a food, a sore muscle) give concrete advice that fits the targets.
Skipped meals (skippedMeals, daysWithSkip) are the user's own choice, marked in the app: never criticize skipping a meal. Judge the day's totals: if kcal or protein fall short on days with a skip, suggest making the remaining meals bigger (protein first), at most ~40% bigger each.
In the training program, exercises marked "timed" have reps in SECONDS held; exercises marked "sided" have reps and seconds as the TOTAL for both sides, half per side (12 = 6 per side).
Workout notes (sessionNotes) are the user's own words after a session: an exercise skipped and why, a pain, an exercise they cannot do or would rather swap. Take them into account and, when they ask for a lasting change to the program, propose it.
Meals logged from a description (estimatedMeals: restaurant meals and the like) carry AI-estimated values, often 20-30% off: treat those days' kcal as approximate, not as exact adherence data.
A question asking for information or an explanation (how an exercise works, why the weight is flat, what the plan contains) gets an answer only: no draft.
If the answer needs a lasting change to the meal plan or the training program, say so and end your reply with ONE line exactly in this form:
AZIONE: {"kind": "piano_alimentare" | "scheda", "request": "<what to change, in ${lang}>"}
The app does not start anything by itself: it shows the user a button to prepare that draft, and only their tap starts it. So never say you have started or are preparing a draft; offer it (${lang === 'English' ? '"I can prepare it if you like"' : '"se vuoi te la preparo"'}). Do not add the line for one-off advice.
CONTEXT and REVIEW_FACTS are your internal data, not something the user sees: in the reply never mention them, their field names, ids or a "catalog"; talk about foods, meals and exercises by name.
Plain text only, no Markdown (no ** or #); for lists use lines starting with "- ". Say each thing once: never repeat a sentence or a suggestion already in the reply.
Not medical advice: for pain that persists, sharp pain, or medical conditions, recommend seeing a doctor or physiotherapist.`

// Added when the user spoke: the reply is read aloud by the phone.
const VOICE = `The user is talking to you by voice and your reply will be read aloud by a speech synthesizer. Keep it short and conversational (2-4 sentences, ~60 words), no lists, no symbols or abbreviations (write "grams", "kilocalories"); round numbers. The AZIONE line, when needed, is still allowed at the end (it is not read aloud).`

const action = z.object({ kind: z.enum(['piano_alimentare', 'scheda']), request: z.string().min(1) })
// A suggestion as stored: when the chat was opened from a program's "Chiedi al coach", a program change edits that program.
const suggestion = action.extend({ programId: z.number().int().positive().optional() })

// Added when the chat was opened from a program to change it (its "Chiedi al coach").
const EDITING = (name: string) =>
  `The user opened this chat from their training program "${name}" (EDITING below, every row with its numbers) to change it. Anything in it can change:
- exercises: swap one for another (same movement pattern when they want an alternative; explain why), add or remove one, change sets, reps or seconds, rest, load, cardio values, which versions (corto/medio/lungo) a row is in, the order;
- days: on which weekday a day goes (weekday 1 = Monday), their order and names, adding or removing a day.
To say on which day a workout fits best, use RECENT_SESSIONS (what they actually did in the last weeks, day by day, with the weekday, including activities logged outside the program such as runs) and the other days of EDITING: keep at least one day between sessions that load the same muscles, no hard day right after a long run, and follow the days they tend to train on. Name the weekday and say why in one or two sentences.
A change they ask for, or agree to, is a change to THAT program: offer it with the AZIONE line, kind "scheda", and a request that says exactly what to change (exercise names, numbers, weekdays): the app edits that program and keeps the rest. Do not offer a whole new program unless they ask for one.`

// The chat shows plain text: drop Markdown emphasis and headings if the model uses them anyway.
export const plain = (t: string) =>
  t
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/^#+\s*/gm, '')
    .trim()

// Pull the optional "AZIONE: {...}" line off the end of a reply.
export function splitAction(reply: string) {
  const m = reply.match(/\n?\s*AZIONE:\s*(\{[\s\S]*\})\s*$/)
  if (!m) return { text: plain(reply), action: null }
  try {
    return { text: plain(reply.slice(0, m.index)), action: action.parse(JSON.parse(m[1]!)) }
  } catch {
    return { text: plain(reply.slice(0, m.index)), action: null }
  }
}

// One conversation of the main chat: the talks during a workout (coach/session.ts) are their own threads.
const inChat = (chatId: number) => and(eq(coachMessages.userId, uid()), eq(coachMessages.chatId, chatId))

/** A new conversation: the chat bubble always opens one, imports start their own. */
export const newChat = () => db.insert(coachChats).values({ userId: uid() }).returning({ id: coachChats.id }).get().id

/** The id if that conversation is the user's own (another user's behaves like a missing one). */
export const ownChat = (id: number) =>
  db
    .select({ id: coachChats.id })
    .from(coachChats)
    .where(and(eq(coachChats.userId, uid()), eq(coachChats.id, id)))
    .get()?.id ?? null

/** The conversation with the newest message, if any. */
export const latestChat = () =>
  db
    .select({ id: coachMessages.chatId })
    .from(coachMessages)
    .where(and(eq(coachMessages.userId, uid()), sql`${coachMessages.chatId} is not null`))
    .orderBy(desc(coachMessages.id))
    .get()?.id ?? null

const TITLE = 80

/**
 * The old conversations, newest activity first: the first thing asked as the title and the drafts the coach made in it (with their status, so the list says which wait for
 * an answer). Conversations with no messages (a send that failed before saving) are left out.
 */
export function listChats() {
  const drafts = Map.groupBy(
    db
      .select({ chatId: coachMessages.chatId, id: aiProposals.id, kind: aiProposals.kind, status: aiProposals.status, origin: aiProposals.origin })
      .from(coachMessages)
      .innerJoin(aiProposals, eq(aiProposals.id, coachMessages.proposalId))
      .where(and(eq(coachMessages.userId, uid()), sql`${coachMessages.chatId} is not null`))
      .orderBy(asc(coachMessages.id))
      .all(),
    (d) => d.chatId,
  )
  return chatRows().map((c) => ({ ...c, proposals: (drafts.get(c.id) ?? []).map(({ chatId: _, ...d }) => d) }))
}

const chatRows = () =>
  db
    .select({
      id: coachChats.id,
      title: sql<string>`coalesce(${coachChats.title}, (select substr(f.content, 1, ${TITLE}) from ${coachMessages} f where f.chat_id = ${coachChats.id} order by f.role != 'user', f.id limit 1))`,
    })
    .from(coachChats)
    .innerJoin(coachMessages, eq(coachMessages.chatId, coachChats.id))
    .where(eq(coachChats.userId, uid()))
    .groupBy(coachChats.id)
    .orderBy(desc(sql`max(${coachMessages.createdAt})`), desc(sql`max(${coachMessages.id})`))
    .all()

/** The user's own name for a conversation; false when it is not theirs. */
export function renameChat(id: number, title: string) {
  return (
    db
      .update(coachChats)
      .set({ title })
      .where(and(eq(coachChats.userId, uid()), eq(coachChats.id, id)))
      .returning({ id: coachChats.id })
      .all().length > 0
  )
}

/** Deletes one conversation with its messages; false when it is not the user's. */
export function deleteChat(id: number) {
  return (
    db
      .delete(coachChats)
      .where(and(eq(coachChats.userId, uid()), eq(coachChats.id, id)))
      .returning({ id: coachChats.id })
      .all().length > 0
  )
}

// Messages with the live status of the draft they refer to, so cards render without extra calls.
export const listMessages = (chatId: number | null) =>
  chatId === null
    ? []
    : db
        .select({
          message: coachMessages,
          proposal: {
            id: aiProposals.id,
            kind: aiProposals.kind,
            status: aiProposals.status,
            error: aiProposals.error,
            origin: aiProposals.origin,
            request: aiProposals.request,
            createdAt: aiProposals.createdAt,
          },
        })
        .from(coachMessages)
        .leftJoin(aiProposals, eq(aiProposals.id, coachMessages.proposalId))
        .where(inChat(chatId))
        .orderBy(asc(coachMessages.id))
        .all()
        .map(({ message, proposal }) => ({ ...message, proposal: proposal?.id ? proposal : null }))

const say = (chatId: number, values: Omit<typeof coachMessages.$inferInsert, 'userId' | 'chatId' | 'sessionId'>) =>
  db
    .insert(coachMessages)
    .values({ ...values, userId: uid(), chatId })
    .returning()
    .get()

// A card in the chat that follows one draft from "in preparazione" to "da approvare".
const proposalCard = (chatId: number, p: { id: number; kind: 'piano_alimentare' | 'scheda' }) =>
  say(chatId, { role: 'assistant', kind: 'proposal', proposalId: p.id, content: coachText().started(coachText().kinds[p.kind]) })

export type ChatAction = 'revisione' | 'piano_alimentare' | 'scheda'

/**
 * Quick actions from the chat. The caller has already checked the limits.
 * - revisione: the computed facts as a card, then a draft for the plan and one for the program;
 * - piano_alimentare / scheda: a new draft from scratch.
 * `request` is what the user typed alongside, passed to the coach as the request.
 */
export function runAction(act: ChatAction, request: string | null, chatId: number) {
  const label = coachText().actions[act]
  say(chatId, { role: 'user', kind: 'action', content: request ? `${label}: ${request}` : label })
  if (act === 'revisione') {
    const facts = reviewFacts()
    say(chatId, { role: 'assistant', kind: 'review', data: facts, content: coachText().reviewMessage(facts.notes.join(' ')) })
    for (const kind of ['piano_alimentare', 'scheda'] as const) proposalCard(chatId, startProposal(kind, request, 'revisione', facts))
  } else {
    proposalCard(chatId, startProposal(act, request, 'generazione'))
  }
  return listMessages(chatId)
}

/**
 * The user's ok on a change the coach offered: starts the draft and turns the suggestion into its card.
 * The caller has already checked the limits. Null when there is no pending suggestion with that id.
 */
export function acceptSuggestion(id: number) {
  const mine = and(eq(coachMessages.userId, uid()), eq(coachMessages.id, id))
  const row = db.select().from(coachMessages).where(mine).get()
  if (!row || row.kind !== 'suggestion' || row.chatId === null) return null
  const { kind, request, programId } = suggestion.parse(row.data)
  // The program to edit, if it is still there.
  const target = kind === 'scheda' && programId && programToEdit(programId) ? programId : null
  const p = startProposal(kind, request, 'chat', undefined, target)
  db.update(coachMessages)
    .set({ kind: 'proposal', proposalId: p.id, content: coachText().started(coachText().kinds[p.kind]) })
    .where(mine)
    .run()
  return listMessages(row.chatId)
}

/**
 * A message to the coach, typed or spoken (`voice`: shorter replies, meant to be heard). `onDelta` gets the reply as it
 * is written (the chat streams it); the saved answer is returned at the end. `programId`: the chat was opened from that
 * program to change it, so a program change the coach offers edits it. `chatId`: the conversation it goes in (a new one
 * without it); the coach sees only that conversation's history.
 */
export async function sendMessage(
  content: string,
  opts: { chatId?: number; voice?: boolean; programId?: number | null; fetchFn?: typeof fetch; onDelta?: (text: string) => void } = {},
) {
  const { voice, programId, chatId = newChat(), ...chatOpts } = opts
  const editing = programId ? programToEdit(programId) : null
  const history = db.select().from(coachMessages).where(inChat(chatId)).orderBy(desc(coachMessages.id)).limit(HISTORY).all().reverse()
  say(chatId, { role: 'user', content })

  const ctx = userContext()
  const messages: ChatMessage[] = [
    {
      role: 'system',
      content: [
        `${system(replyLanguage())}${voice ? `\n${VOICE}` : ''}`,
        editing && `${EDITING(editing.name)}\n\nEDITING: ${JSON.stringify(editing)}\n\nRECENT_SESSIONS: ${JSON.stringify(recentSessions())}`,
        `CONTEXT: ${JSON.stringify(ctx)}`,
        `REVIEW_FACTS: ${JSON.stringify(reviewFacts())}`,
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content },
  ]
  const reply = await chat(messages, { thinking: false, maxTokens: 1200, timeoutMs: 120_000, prose: true, ...chatOpts })
  const { text, action: act } = splitAction(reply)
  const answer = say(chatId, { role: 'assistant', content: withoutIds(text) || '…' })
  // A change is only offered: the draft starts when the user taps "Prepara" on this card.
  if (act) {
    const data = act.kind === 'scheda' && editing && programId ? { ...act, programId } : act
    say(chatId, { role: 'assistant', kind: 'suggestion', data, content: coachText().suggestion(coachText().kinds[act.kind], act.request) })
  }
  return answer
}
