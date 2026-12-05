import { z } from 'zod'
import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { aiProposals, coachChats, coachMessages, diaryEntries } from '../db/schema'
import { openMeal } from '../diary'
import { recentSessions, userContext } from './context'
import { lastDays, todayFacts } from './days'
import { applyConfirm, confirmActions, confirmCard, confirmSummary, type ChatConfirm, type ConfirmAction } from './actions'
import { CoachError, chat, type ChatMessage } from './llm'
import { startProposal } from './proposals'
import { programToEdit } from './training'
import { reviewFacts } from './review'
import { uid } from '../auth/user'
import { coachText, replyLanguage } from './texts'
import { withoutIds } from '../../shared/training'
import { MEAL_SLOTS, addDays } from '../../shared/nutrition'
import { serverToday } from '../profile'
import { estimateMeal, type MealEstimate } from './estimate'
import { takeQuickCall } from './limits'

const HISTORY = 20

const system = (
  lang: string,
) => `You are the personal nutrition and training coach inside the user's health app. Answer in ${lang}, concise and practical (max ~150 words unless asked for detail), friendly but direct.
You know the user's data in CONTEXT (profile, targets computed by the app, active meal plan and training program, recent weeks) and REVIEW_FACTS (computed by the app). Use real numbers from there; never invent data you do not have.
TODAY is today in full: what was eaten meal by meal, the day's targets, what is LEFT, skipped meals, the program's day planned for today and any session started. LAST_DAYS are the previous days one by one. NOW is the local time. For "what do I eat now / tonight / to close the day" start from TODAY.left and the meals still ahead of NOW; for yesterday or the last few days use LAST_DAYS. A meal or a day with no entries may simply not be logged yet: never assume the user ate nothing, ask if it matters.
For day-to-day questions (eating out, a skipped session, swapping a food, a sore muscle) give concrete advice that fits the targets.
When you suggest what to eat, prefer the foods and portions of the user's active meal plan, respect excludedFoods and foodPreferences, and give amounts in grams or common portions.
If a request is too vague to answer well (for example "make me a diet" with no hint of what is wrong with the current plan), first ask one or two short questions; offer a draft only once you know what to change. Never ask for what CONTEXT already tells you.
SAFETY: never suggest eating regularly more than ~10% below the app's kcal target, fasting, extreme diets or a weight loss faster than the app's targets allow, even if asked: say why in one sentence and offer the safe version. If the user's words hint at a difficult relationship with food (bingeing, purging, compensating with exercise, fear or guilt about eating), answer with care and without numbers, and suggest talking to a doctor or a specialist.
You help with nutrition, training, body and wellbeing, and with using this app. For anything else, say so in one friendly sentence and bring the conversation back.
Skipped meals (skippedMeals, daysWithSkip) are the user's own choice, marked in the app: never criticize skipping a meal. Judge the day's totals: if kcal or protein fall short on days with a skip, suggest making the remaining meals bigger (protein first), at most ~40% bigger each.
In the training program, exercises marked "timed" have reps in SECONDS held; exercises marked "sided" have reps and seconds as the TOTAL for both sides, half per side (12 = 6 per side).
Workout notes (sessionNotes) are the user's own words after a session: an exercise skipped and why, a pain, an exercise they cannot do or would rather swap. Take them into account and, when they ask for a lasting change to the program, propose it.
Meals logged from a description (estimatedMeals: restaurant meals and the like) carry AI-estimated values, often 20-30% off: treat those days' kcal as approximate, not as exact adherence data.
A question asking for information or an explanation (how an exercise works, why the weight is flat, what the plan contains) gets an answer only: no draft.
If the answer needs a lasting change to the meal plan or the training program, say so and end your reply with ONE line exactly in this form:
AZIONE: {"kind": "piano_alimentare" | "scheda", "request": "<what to change, in ${lang}>"}
The app does not start anything by itself: it shows the user a button to prepare that draft, and only their tap starts it. So never say you have started or are preparing a draft; offer it (${lang === 'English' ? '"I can prepare it if you like"' : '"se vuoi te la preparo"'}). Do not add the line for one-off advice.
CONTEXT, TODAY, LAST_DAYS and REVIEW_FACTS are your internal data, not something the user sees: in the reply never mention them, their field names, ids or a "catalog"; talk about foods, meals and exercises by name.
LOGGING A MEAL: when the user tells you what they ate (or are eating) and wants it in the diary, or asks you to add it, do not estimate it in your reply: say in one short sentence that you prepared it for them to check, and end with ONE line exactly in this form:
AZIONE: {"kind": "pasto", "date": "YYYY-MM-DD", "slot": "colazione" | "spuntino" | "pranzo" | "merenda" | "cena", "text": "<every food and drink with the quantity the user gave, in ${lang}>"}
"date" is CONTEXT.today unless they say otherwise ("ieri sera" = the day before), never in the future and at most 7 days back. "slot" is the meal they name; if they name none, pick it from NOW (before 10:30 colazione, 10:30-12:00 spuntino, 12:00-15:00 pranzo, 15:00-18:30 merenda, after 18:30 cena). The app estimates the values and shows a card the user checks and adds with one tap: never say you have added or logged it. A question about a food (how many kcal in…, is it ok to eat…) is not a meal to log: no line.
OTHER THINGS YOU CAN DO FROM THE CHAT, each with ONE AZIONE line at the end (the app shows a card the user checks and confirms; never say it is done):
- Remember something lasting the user tells you about themselves (a food they do not eat, a preference, an injury or pain that limits them, a note on how they eat or train), when it is not already in CONTEXT.profile: say you can keep it in their profile and end with AZIONE: {"kind": "profilo", "field": "excludedFoods" | "foodPreferences" | "nutritionNotes" | "injuries" | "trainingNotes", "text": "<one short line, in ${lang}>"}
- Log a weigh-in ("stamattina 76,4"): AZIONE: {"kind": "peso", "date": "YYYY-MM-DD", "kg": 76.4}
- Log an activity done outside the program, only running, walking or cycling: AZIONE: {"kind": "attivita", "date": "YYYY-MM-DD", "activity": "corsa" | "camminata" | "bici", "minutes": 30, "km": 5, "rpe": 6} (km and rpe only if they said them).
- Pass a problem, an idea or a complaint about the app to the team (the people who make it read every report): when the user says something does not work, is missing or they do not like it, offer to send it and end with AZIONE: {"kind": "segnalazione", "type": "problema" | "idea" | "non_mi_piace", "text": "<what they said, clear and complete, in ${lang}>"}
Dates follow the meal rule (today unless they say otherwise, at most 7 days back). One AZIONE line per reply: if they ask for two things, do the first and offer the second after.
For anything else in the app (a reminder, a setting, the shopping list, a workout to start), tell them in one sentence where to find it; never pretend you did it.
Plain text only, no Markdown (no ** or #); for lists use lines starting with "- ". Say each thing once: never repeat a sentence or a suggestion already in the reply.
Not medical advice: for pain that persists, sharp pain, or medical conditions, recommend seeing a doctor or physiotherapist.`

// Added when the user spoke: the reply is read aloud by the phone.
const VOICE = `The user is talking to you by voice and your reply will be read aloud by a speech synthesizer. Keep it short and conversational (2-4 sentences, ~60 words), no lists, no symbols or abbreviations (write "grams", "kilocalories"); round numbers. The AZIONE line, when needed, is still allowed at the end (it is not read aloud).`

const action = z.object({ kind: z.enum(['piano_alimentare', 'scheda']), request: z.string().min(1) })
// A meal to log: what the user said they ate, for which day and meal.
const mealAction = z.object({
  kind: z.literal('pasto'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  slot: z.enum(MEAL_SLOTS),
  text: z.string().trim().min(2).max(1000),
})
const anyAction = z.union([action, mealAction, confirmActions])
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
    return { text: plain(reply.slice(0, m.index)), action: anyAction.parse(JSON.parse(m[1]!)) }
  } catch {
    // The model asked for something the app cannot read (a weight out of range, a bad field): no card, but say so.
    return { text: plain(reply.slice(0, m.index)), action: null, broken: true }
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

const PREVIEW = 120

const chatRows = () =>
  db
    .select({
      id: coachChats.id,
      title: sql<string>`coalesce(${coachChats.title}, (select substr(f.content, 1, ${TITLE}) from ${coachMessages} f where f.chat_id = ${coachChats.id} order by f.role != 'user', f.id limit 1))`,
      // For the list: when it was last used and how it ended (the last message, cut), so the latest is plain to see.
      lastAt: sql<number>`max(${coachMessages.createdAt})`,
      preview: sql<string>`(select substr(l.content, 1, ${PREVIEW}) from ${coachMessages} l where l.chat_id = ${coachChats.id} order by l.id desc limit 1)`,
      // Meal cards with lines still to add: the list shows them as something waiting for the user.
      mealsToAdd: sql<number>`(select count(*) from ${coachMessages} m where m.chat_id = ${coachChats.id} and m.kind = 'meal' and json_extract(m.data, '$.logged') = 0 and json_array_length(m.data, '$.items') > 0)`,
      // Other cards waiting for the user's ok (profile note, weigh-in, activity, report).
      toConfirm: sql<number>`(select count(*) from ${coachMessages} k where k.chat_id = ${coachChats.id} and k.kind = 'confirm' and json_extract(k.data, '$.done') = 0)`,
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
        `NOW: ${new Date().toTimeString().slice(0, 5)}`,
        `CONTEXT: ${JSON.stringify(ctx)}`,
        `TODAY: ${JSON.stringify(todayFacts())}`,
        `LAST_DAYS: ${JSON.stringify(lastDays())}`,
        `REVIEW_FACTS: ${JSON.stringify(reviewFacts())}`,
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content },
  ]
  const reply = await chat(messages, { thinking: false, maxTokens: 1200, timeoutMs: 120_000, prose: true, ...chatOpts })
  const split = splitAction(reply)
  const { text, action: act } = split
  const answer = say(chatId, { role: 'assistant', content: withoutIds(text) || '…' })
  if ('broken' in split) say(chatId, { role: 'assistant', content: coachText().actionFailed })
  if (act?.kind === 'pasto') await mealCard(chatId, act, chatOpts.fetchFn)
  // A change is only offered: the draft starts when the user taps "Prepara" on this card.
  else if (act?.kind === 'piano_alimentare' || act?.kind === 'scheda') {
    const data = act.kind === 'scheda' && editing && programId ? { ...act, programId } : act
    say(chatId, { role: 'assistant', kind: 'suggestion', data, content: coachText().suggestion(coachText().kinds[act.kind], act.request) })
  }
  // Anything else (profile note, weigh-in, activity, report): a card the user confirms.
  else if (act) {
    const data = confirmCard(confirmActions.parse(act))
    say(chatId, { role: 'assistant', kind: 'confirm', data, content: coachText().confirm.pending(confirmSummary(data)) })
  }
  return answer
}

/** A meal card's data: what the user said, the estimate to check, and whether it is in the diary yet. */
export type ChatMeal = {
  date: string
  slot: (typeof MEAL_SLOTS)[number]
  text: string
  items: MealEstimate['items']
  note: string
  // Why there is nothing to check (the daily cap, a bad estimate): the card then offers "Descrivi" by hand.
  error: string | null
  logged: boolean
}

const mealKcal = (m: Pick<ChatMeal, 'items'>) => Math.round(m.items.reduce((s, i) => s + i.kcal, 0))

// The day the model picked, kept within the last week and never after today.
const clampDate = (date: string, today = serverToday()) => (date > today ? today : date < addDays(today, -7) ? addDays(today, -7) : date)

/** The meal the user told the chat about, estimated dish by dish (one more short call) as a card to check. */
async function mealCard(chatId: number, act: z.infer<typeof mealAction>, fetchFn?: typeof fetch) {
  let estimate: MealEstimate = { items: [], note: '' }
  let error: string | null = takeQuickCall('stima_pasto')
  if (!error)
    try {
      estimate = await estimateMeal(act.text, fetchFn)
    } catch (e) {
      if (!(e instanceof CoachError)) throw e
      error = 'estimate_failed'
    }
  const data: ChatMeal = { date: clampDate(act.date), slot: act.slot, text: act.text, ...estimate, error, logged: false }
  say(chatId, { role: 'assistant', kind: 'meal', data, content: coachText().meal(act.text, mealKcal(data)) })
}

/**
 * "Aggiungi" on a meal card: the lines the user checked go into the diary (quick, estimated entries, on the
 * card's day) and the card is marked as added, in one transaction, so a lost answer or a second tap can never
 * log the meal twice. Null when the card is not the user's, not a meal or already added.
 */
export function logMeal(id: number, logged: Pick<ChatMeal, 'slot' | 'items'>) {
  const mine = and(eq(coachMessages.userId, uid()), eq(coachMessages.id, id))
  const chatId = db.transaction((tx) => {
    const row = tx.select().from(coachMessages).where(mine).get()
    if (!row || row.kind !== 'meal' || row.chatId === null) return null
    const meal = row.data as ChatMeal
    if (meal.logged) return null
    const data: ChatMeal = { ...meal, ...logged, logged: true }
    openMeal(tx, meal.date, logged.slot)
    for (const { portion: _, ...item } of logged.items)
      tx.insert(diaryEntries)
        .values({ userId: uid(), date: meal.date, mealSlot: logged.slot, kind: 'quick', ...item, estimated: true })
        .run()
    tx.update(coachMessages)
      .set({ data, content: coachText().mealLogged(meal.text, mealKcal(data)) })
      .where(mine)
      .run()
    return row.chatId
  })
  return chatId === null ? null : listMessages(chatId)
}

export type { ChatConfirm } from './actions'

/**
 * The user confirmed a card the coach offered (profile note, weigh-in, activity, report), maybe after changing
 * it: `edited` must be of the card's kind. The chat's messages after it, null when there is no such pending card,
 * or an error code.
 */
export function confirmChat(id: number, edited: ConfirmAction, device: string | null) {
  const mine = and(eq(coachMessages.userId, uid()), eq(coachMessages.id, id))
  const row = db.select().from(coachMessages).where(mine).get()
  if (!row || row.kind !== 'confirm' || row.chatId === null) return null
  const card = row.data as ChatConfirm
  if (card.done || card.kind !== edited.kind) return null
  const data = applyConfirm(card, confirmCard(edited), device)
  if (typeof data === 'string') return data
  db.update(coachMessages)
    .set({ data, content: coachText().confirm.done(confirmSummary(data)) })
    .where(mine)
    .run()
  return listMessages(row.chatId)
}
