import { z } from 'zod'
import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { coachMessages, exercises, workoutSessions } from '../db/schema'
import { getProfile } from '../profile'
import { sessionView } from '../session-view'
import { chat, type ChatMessage } from './llm'
import { plain } from './chat'
import { uid } from '../auth/user'
import { coachText, replyLanguage } from './texts'
import type { TargetChange } from '../../shared/session-view'
import { withoutIds } from '../../shared/training'

/*
  The coach during a workout, asked from the session screen: its own thread per session (coach_messages.session_id),
  not in the main chat. It knows the day being done (exercises, targets, sets so far, the one on screen) and
  answers about form, set-up and what an exercise trains. When something cannot be done today (equipment
  missing, a machine taken, a sore joint) it offers swaps for this session only: a card the user applies with
  one tap (session.swaps, the same as "Cambia"); asked for other sets, reps, rest or duration, the same card
  sets today's target (session.targets, on top of the program's). The program itself never changes from here.
*/

const HISTORY = 20

const system = (
  lang: string,
) => `You are the user's strength & conditioning coach, standing next to them during the workout in SESSION. Answer in ${lang}, short and practical (max ~100 words unless asked for detail): they are between sets, phone in hand.
SESSION lists the day's exercises in order, each with its program "slot", the exercise being done for it, the target, the sets logged so far and what was done last time. CURRENT is the exercise on screen: "this exercise" means that one.
Exercises marked "timed" (held positions like plank): reps are SECONDS held. Exercises marked "sided" (one side at a time: side plank, lunges, single-leg work): reps and seconds, in the target and in the logged sets, are the TOTAL for both sides, half per side (12 = 6 per side); say it that way. Any other exercise done one arm or leg at a time counts reps per side.
Questions about technique, set-up (bench angle, grip, stance, seat height), breathing, what an exercise trains, which weight to pick, how hard to push: answer from the exercise data and good coaching practice. Use the real numbers in SESSION; never invent data you do not have.
When the user cannot do an exercise today (equipment missing or busy, a different gym, a sore joint) or asks to change exercises, propose a replacement for THIS SESSION only, chosen from CATALOG, preferring the same movement "pattern" and equipment the user says they have. Decide: recommend ONE exercise (at most one alternative, in one sentence) and say why in a line; do not weigh options back and forth. If the best one is already in the day, say so and pick another, or suggest adding sets to that one. Respect PERSON.injuries. The same goes when they ask to change today's sets, reps, rest or duration of an exercise. Then end your reply with ONE line exactly in this form:
CAMBI: [{"slot": <slot of the exercise>, "to": <exerciseId from CATALOG>, "sets": <n>, "repsMin": <n>, "repsMax": <n>, "restSec": <n>, "durationMin": <n>}]
Give only what changes: "to" for another exercise ("to" equal to the slot puts the planned one back), the numbers for today's target (reps are seconds for timed exercises). When the new exercise is of another kind than the planned one (strength instead of cardio or the other way round), always give its target: sets and reps, or durationMin. Several exercises can be changed in one line. Only off-plan exercises (slot null) cannot be changed.
The app shows a card with an Apply button and nothing changes until the user taps it, so offer it ("${lang === 'English' ? 'tap Apply to switch' : 'tocca Applica per cambiarlo'}"). Never say a change is done, saved or set: only that tap does it. If the user says the button is not there, do not pretend: write the CAMBI line again.
This changes today's session only. If the user wants the change for good, tell them to ask in the coach chat, which prepares a new program to approve.
SESSION, CATALOG, slots and ids are your internal data, not something the user sees: in the reply never mention them (no "catalog", "slot", ids or field names); call exercises only by name. The ids go only in the CAMBI line.
Plain text only, no Markdown; for lists use lines starting with "- ". Say each thing once: never repeat a sentence or a suggestion already in the reply.
Not medical advice: for sharp or persisting pain, stop the exercise and recommend a doctor or physiotherapist.`

const VOICE = `The user is talking to you by voice and your reply will be read aloud. Keep it to 2-3 short spoken sentences, no lists, no symbols or abbreviations; round numbers. The CAMBI line, when needed, is still allowed at the end (it is not read aloud).`

const count = (max: number) => z.number().int().min(1).max(max).optional()
const swapLine = z
  .array(
    z.object({
      slot: z.number().int(),
      to: z.number().int().optional(),
      sets: count(10),
      repsMin: count(300),
      repsMax: count(300),
      restSec: z.number().int().min(0).max(600).optional(),
      durationMin: z.number().positive().max(300).optional(),
    }),
  )
  .min(1)

/*
  One change of the card: the exercise done in a slot (`to`, the current one when only the target
  changes) and, when given, today's target (`target` is applied on top of the program's, `shown` is
  the whole of it for the card).
*/
export type SessionSwap = {
  slot: number
  to: number
  from: string
  toName: string
  target?: TargetChange
  shown?: TargetChange & { exercise: { kind: string; timed: boolean; sided: boolean } }
}
export type SwapsData = { swaps: SessionSwap[]; applied: boolean }

const mineSession = (id: number) => and(eq(workoutSessions.userId, uid()), eq(workoutSessions.id, id))
const thread = (sessionId: number) => and(eq(coachMessages.userId, uid()), eq(coachMessages.sessionId, sessionId))

export const listSessionMessages = (sessionId: number) => db.select().from(coachMessages).where(thread(sessionId)).orderBy(asc(coachMessages.id)).all()

// Pull the optional "CAMBI: [...]" line off the end of a reply.
export function splitSwaps(reply: string) {
  const m = reply.match(/\n?\s*CAMBI:\s*(\[[\s\S]*\])\s*$/)
  if (!m) return { text: plain(reply), swaps: null }
  try {
    return { text: plain(reply.slice(0, m.index)), swaps: swapLine.parse(JSON.parse(m[1]!)) }
  } catch {
    return { text: plain(reply.slice(0, m.index)), swaps: null }
  }
}

const compact = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '' && v !== false))

// What the model sees about the session, the person and the exercises it may swap to.
function sessionContext(view: NonNullable<ReturnType<typeof sessionView>>, currentExerciseId: number | null) {
  const profile = getProfile()
  const catalog = db.select().from(exercises).where(eq(exercises.userId, uid())).orderBy(asc(exercises.name)).all()
  const items = view.items.map((it) => ({
    slot: it.target?.exerciseId ?? null,
    exercise: compact({
      id: it.exercise.id,
      name: it.exercise.name,
      kind: it.exercise.kind,
      pattern: it.exercise.pattern,
      muscles: it.exercise.muscles.join(', '),
      equipment: it.exercise.equipment.join(', '),
      timed: it.exercise.timed,
      sided: it.exercise.sided,
      benchAngle: it.exercise.benchAngle,
      howTo: it.exercise.notes,
    }),
    ...(it.original && { insteadOf: it.original.name }),
    ...(it.missing && { cannotBeDoneHere: true }),
    target: it.target
      ? compact({
          sets: it.target.sets,
          repsMin: it.target.repsMin,
          repsMax: it.target.repsMax,
          repsBySet: it.target.repsBySet,
          warmupSets: it.target.warmupSets,
          supersetWithNext: it.target.supersetWithNext || undefined,
          targetLoadKg: it.target.targetLoadKg,
          restSec: it.target.restSec,
          durationMin: it.target.durationMin,
          distanceKm: it.target.distanceKm,
          targetPace: it.target.targetPace,
          hrZone: it.target.hrZone,
          cardioType: it.target.cardioType,
          notes: it.target.notes,
        })
      : 'off-plan',
    setsDone: it.sets.map((s) => compact({ reps: s.reps, loadKg: s.loadKg, durationMin: s.durationMin, distanceKm: s.distanceKm })),
    ...(it.last && { lastTime: it.last.sets.map((s) => compact({ reps: s.reps, loadKg: s.loadKg })) }),
  }))
  const current = view.items.find((it) => it.exercise.id === currentExerciseId)?.exercise.name ?? null
  return {
    SESSION: compact({ day: view.session.label, place: view.session.place, started: !!view.session.startedAt, exercises: items }),
    CURRENT: current,
    PERSON: compact({
      experience: profile?.experience,
      injuries: profile?.injuries,
      trainingNotes: profile?.trainingNotes,
      equipmentAtPlace: view.session.place && view.session.place !== 'palestra' ? profile?.equipmentByPlace[view.session.place] : null,
    }),
    CATALOG: catalog.map((e) => compact({ id: e.id, name: e.name, kind: e.kind, pattern: e.pattern, equipment: e.equipment.join(', ') })),
  }
}

const STRENGTH_NONE = { sets: null, repsMin: null, repsMax: null, targetLoadKg: null, restSec: null }
const CARDIO_NONE = { durationMin: null, distanceKm: null, targetPace: null, hrZone: null, cardioType: null }
const TARGET_KEYS = [...Object.keys(STRENGTH_NONE), ...Object.keys(CARDIO_NONE)] as (keyof TargetChange)[]
const drop = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>

/*
  Today's target for a slot from the numbers the model gave. Switching between cardio and the rest
  clears the planned values that no longer apply and, when the model gave none, uses a plain default
  (the planned 30 minutes of running mean nothing for push-ups).
*/
function targetFor(
  line: z.infer<typeof swapLine>[number],
  exercise: { kind: string; timed: boolean },
  plannedKind: string,
  changing: boolean,
): TargetChange | undefined {
  const cardio = exercise.kind === 'cardio'
  // Only when the exercise changes: once it is done, today's target already fits it.
  const crossing = changing && cardio !== (plannedKind === 'cardio')
  if (cardio) {
    const durationMin = line.durationMin ?? (crossing ? 20 : undefined)
    if (durationMin === undefined) return undefined
    return { ...(crossing && STRENGTH_NONE), durationMin }
  }
  const given = drop({ sets: line.sets, repsMin: line.repsMin ?? line.repsMax, repsMax: line.repsMax ?? line.repsMin, restSec: line.restSec })
  if (!crossing) return Object.keys(given).length ? given : undefined
  const defaults = exercise.timed ? { sets: 3, repsMin: 30, repsMax: 45, restSec: 45 } : { sets: 3, repsMin: 8, repsMax: 12, restSec: 90 }
  return { ...CARDIO_NONE, targetLoadKg: null, ...defaults, ...given }
}

// The changes the model offered, kept only when they make sense: a planned slot of this session, an exercise of the catalog, something that changes.
function checkSwaps(view: NonNullable<ReturnType<typeof sessionView>>, lines: z.infer<typeof swapLine>): SessionSwap[] {
  const catalog = new Map(
    db
      .select()
      .from(exercises)
      .where(eq(exercises.userId, uid()))
      .all()
      .map((e) => [e.id, e]),
  )
  const seen = new Set<number>()
  return lines.flatMap((line) => {
    const { slot } = line
    const item = view.items.find((it) => it.target?.exerciseId === slot)
    const exercise = catalog.get(line.to ?? item?.exercise.id ?? -1)
    const planned = catalog.get(slot)
    if (!item?.target || !exercise || !planned || seen.has(slot)) return []
    const changing = exercise.id !== item.exercise.id
    const target = targetFor(line, exercise, planned.kind, changing)
    if (!changing && !target) return []
    seen.add(slot)
    // The whole target the card shows: the program's (today's, if the exercise stays) with the change on top.
    const base = changing ? item.planned : item.target
    const shown = target && {
      ...TARGET_KEYS.reduce<TargetChange>((o, k) => ({ ...o, [k]: base?.[k] ?? null }), {}),
      ...target,
      exercise: { kind: exercise.kind, timed: exercise.timed, sided: exercise.sided },
    }
    return [{ slot, to: exercise.id, from: item.exercise.name, toName: exercise.name, ...(target && { target, shown }) }]
  })
}

// "Panca piana → Piegamenti", "Piegamenti: 3×10-12", "Corsa → Piegamenti (3×10-12)": what the thread keeps of a card.
function describe(s: SessionSwap) {
  const t = s.shown
  const numbers =
    t &&
    (t.durationMin != null && t.exercise.kind === 'cardio'
      ? `${t.durationMin} min`
      : t.sets
        ? `${t.sets}×${t.repsMin === t.repsMax ? t.repsMin : `${t.repsMin}-${t.repsMax}`}`
        : null)
  if (s.from === s.toName) return numbers ? `${s.toName}: ${numbers}` : s.toName
  return numbers ? `${s.from} → ${s.toName} (${numbers})` : `${s.from} → ${s.toName}`
}

/**
 * A message to the coach during a workout. `exerciseId`: the exercise on screen. Null when the session is not the
 * user's. The caller has already checked the limits.
 */
export async function sendSessionMessage(
  sessionId: number,
  content: string,
  opts: { exerciseId?: number | null; voice?: boolean; fetchFn?: typeof fetch; onDelta?: (text: string) => void } = {},
) {
  const view = sessionView(sessionId)
  if (!view) return null
  const { exerciseId, voice, ...chatOpts } = opts
  const history = db.select().from(coachMessages).where(thread(sessionId)).orderBy(desc(coachMessages.id)).limit(HISTORY).all().reverse()
  db.insert(coachMessages).values({ userId: uid(), sessionId, role: 'user', content }).run()

  const ctx = sessionContext(view, exerciseId ?? null)
  const messages: ChatMessage[] = [
    {
      role: 'system',
      content: `${system(replyLanguage())}${voice ? `\n${VOICE}` : ''}\n\n${Object.entries(ctx)
        .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
        .join('\n\n')}`,
    },
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content },
  ]
  const reply = await chat(messages, { thinking: false, maxTokens: 1000, timeoutMs: 90_000, prose: true, ...chatOpts })
  const { text, swaps } = splitSwaps(reply)
  const say = (values: Omit<typeof coachMessages.$inferInsert, 'userId' | 'sessionId'>) =>
    db
      .insert(coachMessages)
      .values({ ...values, userId: uid(), sessionId })
      .returning()
      .get()
  const answer = say({ role: 'assistant', content: withoutIds(text) || '…' })
  const offered = swaps ? checkSwaps(view, swaps) : []
  if (offered.length)
    say({
      role: 'assistant',
      kind: 'swaps',
      data: { swaps: offered, applied: false } satisfies SwapsData,
      content: coachText().swaps(offered.map(describe).join(', ')),
    })
  return answer
}

/** "Applica" on a swaps card: today's session does those exercises instead. Null when there is no such card. */
export function applySessionSwaps(sessionId: number, messageId: number) {
  const row = db
    .select()
    .from(coachMessages)
    .where(and(thread(sessionId), eq(coachMessages.id, messageId)))
    .get()
  const session = db.select().from(workoutSessions).where(mineSession(sessionId)).get()
  if (!row || row.kind !== 'swaps' || !session) return null
  const data = row.data as SwapsData
  const swaps = { ...session.swaps }
  const targets = { ...session.targets }
  for (const s of data.swaps) {
    const key = String(s.slot)
    const same = (swaps[key] ?? s.slot) === s.to
    if (s.to === s.slot) delete swaps[key]
    else swaps[key] = s.to
    // Same exercise: the new numbers go on top of today's. Another one: only its own.
    if (s.target) targets[key] = same ? { ...targets[key], ...s.target } : s.target
    else if (!same) delete targets[key]
  }
  db.transaction((tx) => {
    tx.update(workoutSessions)
      .set({ swaps, targets, updatedAt: sql`(unixepoch())` })
      .where(mineSession(sessionId))
      .run()
    tx.update(coachMessages)
      .set({ data: { ...data, applied: true } satisfies SwapsData })
      .where(eq(coachMessages.id, row.id))
      .run()
  })
  return listSessionMessages(sessionId)
}
