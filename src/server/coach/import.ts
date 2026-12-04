import { z } from 'zod'
import { and, asc, eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { EXERCISE_KINDS, aiProposals, coachMessages, exercises, type AiProposal } from '../db/schema'
import { createProgram, programExerciseInput } from '../training'
import { uid } from '../auth/user'
import type { ChatMessage } from './llm'
import { askForDraft, startInBackground } from './generation'
import { newChat } from './chat'
import { coachText, replyLanguage, type Problem } from './texts'
import type { TrainingDraft } from './training'
import { findExercise, nameScore, nameTokens, refines, sameExercise } from '../../shared/exercise-names'
import { setReps } from '../../shared/training'

/*
  A program someone else wrote (the person's trainer), read from the text of a PDF on the phone and
  copied as it is: the coach transcribes, it does not design. No corto/medio/lungo versions, no time
  budgets: every row is in every version. Each exercise is matched to the catalog; what the catalog
  lacks becomes a new exercise of the person's catalog, made only when the draft is approved. The draft
  asks "did I get it right?": the person approves it or says what is wrong, and a corrected draft
  follows (same conversation, one more turn).
*/

const newExercise = z.object({
  name: z.string().trim().min(1).max(80),
  // The trainer's own name for it, for the next import to recognise.
  aliases: z.array(z.string().trim().min(1).max(80)).max(4).default([]),
  kind: z.enum(EXERCISE_KINDS),
  pattern: z.string().trim().max(40).nullish(),
  muscles: z.array(z.string().trim().min(1)).max(6).default([]),
  equipment: z.array(z.string().trim().min(1)).max(6).default([]),
  compound: z.boolean().default(false),
  timed: z.boolean().default(false),
  sided: z.boolean().default(false),
})

const importRow = programExerciseInput.omit({ exerciseId: true, minLevel: true, maxLevel: true }).extend({
  // The line of the PDF this row comes from, as written there.
  source: z.string().trim().max(200).default(''),
  exerciseId: z.number().int().positive().nullish(),
  newExercise: newExercise.nullish(),
  // What the coach is not sure about, for the person to check (null when the row is plain).
  doubt: z.string().trim().max(200).nullish(),
  // Reps written per side ("10/10"): the reps are one side's, the app doubles them for a sided exercise.
  perSide: z.boolean().default(false),
  // Reps that change set by set, as written ("12-10-8"): the app takes the range and keeps it in the notes.
  scheme: z.string().trim().max(40).nullish(),
})

export const importOutput = z.object({
  explanation: z.string().min(1),
  program: z.object({
    name: z.string().trim().min(1).max(80),
    goal: z.string().nullish(),
    weeks: z.number().int().min(1).max(52).nullish(),
    notes: z.string().nullish(),
    days: z
      .array(z.object({ name: z.string().trim().min(1).max(60), weekday: z.number().int().min(1).max(7).nullish(), exercises: z.array(importRow).min(1) }))
      .min(1)
      .max(7),
  }),
})

type ImportRow = z.infer<typeof programExerciseInput> & { source: string; doubt: string | null }
// A new exercise of the draft: a negative id stands for it in the rows until approval makes it real.
export type NewExercise = z.infer<typeof newExercise> & { id: number }
export type ImportDraft = Omit<TrainingDraft, 'days'> & {
  imported: true
  days: { name: string; weekday: number | null; exercises: ImportRow[] }[]
  newExercises: NewExercise[]
}

const catalog = () => db.select().from(exercises).where(eq(exercises.userId, uid())).orderBy(asc(exercises.name)).all()

// The words the catalog already uses, so a new exercise speaks the same language as the others.
function vocabulary(all: ReturnType<typeof catalog>) {
  const set = (xs: (string | null)[]) => [...new Set(xs.filter(Boolean))].sort()
  return {
    patterns: set(all.map((e) => e.pattern)),
    muscles: set(all.flatMap((e) => e.muscles)),
    equipment: set(all.flatMap((e) => e.equipment)),
  }
}

export const importSystem = (
  lang: string,
) => `You copy a training program written by a personal trainer into a fitness app. You TRANSCRIBE, you do not design: keep the trainer's days, exercises, order, sets, reps, rest and notes exactly as written, even where you would do otherwise. Never add, drop or reorder exercises; never add warm-up or stretching rows (the app adds its own warm-up and cool-down), but keep the trainer's warm-up instructions in the program "notes". The program "notes" hold only the trainer's general instructions as written (warm-up, cool-down, how to progress), never a summary of your own: null when there are none.
Supersets: exercises the trainer pairs ("v crunch + russian twist 3x20+30", "in superserie con", "superserie", "SS", "triserie", "giant set", a brace or letters like A1/A2) are one row each, in that order, each with its own numbers (20 for the first, 30 for the second), and "supersetWithNext": true on every row of the superset except its last (the app alternates them set by set and rests only after the round). The rest written for the superset goes on each of its rows. Otherwise "supersetWithNext": false.
The text comes from a PDF: lines may be broken or columns mixed. Rebuild the table as the trainer meant it.
For every exercise:
- "source": the exercise's line as written in the text (short).
- Match it to the EXERCISES list by meaning, not by spelling: an exercise's "aka" are its other names ("Spinte manubri panca 30°" = "Panca inclinata con manubri"; "Lat pulldown" = "Lat machine"; "Glute bridge" = "Ponte glutei"). Use "exerciseId" only for the same movement with the same kind of equipment, and prefer the most specific one ("curl concentrato" is "Curl concentrato", not "Curl con manubri"; "lat pull down singolo" is the one-arm one). Otherwise set "exerciseId": null and give "newExercise" with an Italian name in the catalog's style, kind ("pesi" with weights or machines, "corpo_libero" for bodyweight and bands, "cardio"), pattern, muscles and equipment taken from VOCABULARY where they fit, "timed" for held positions (plank, wall sit), "sided" when done one side at a time, and "aliases": the trainer's name for it as written, without numbers. A new name holds no bench angle, sets or load: those go in the row's "notes".
- Trainer shorthand: "man." manubri, "bil." bilanciere, "ez" bilanciere EZ, "p." panca (or "p.piana", "p.30°" = panca inclinata a 30°), "m." / "macch." macchina, "mtp" multipower (Smith machine), "fascia" / "band" elastico, "cavo" cavi, "singolo" / "monolaterale" / "1 braccio" one side at a time, "pectoral m." pectoral machine (butterfly). A fly ("croci", "aperture", "pectoral", "butterfly", "pec deck") and a press ("spinte", "distensioni", "panca", "chest press") are different movements: never match one to the other. "Kickback" with no body part is the triceps one.
- sets, repsMin, repsMax, restSec (seconds), targetLoadKg only when the trainer wrote a load. "6-8" = repsMin 6, repsMax 8; "10" = 10 and 10; "max" = repsMin/repsMax null and say "fino a cedimento" in notes; "30\\"" on a held position = 30 seconds as reps.
- Reps per side ("10/10", "10+10", "10 per gamba"): repsMin/repsMax = ONE side's reps (10) and "perSide": true. Never add the sides up: the app does it.
- Reps that change set by set (a pyramid, "12-10-8", "8-6-6-4"): "scheme" = the sequence exactly as written; the app makes one target per set from it. Otherwise "scheme": null.
- Ramp-up sets ("con set di avvicinamento", "2 serie di avvicinamento", "2 serie di riscaldamento"): "warmupSets" = how many (2 when no number is written), on the row they are written for (a general instruction such as "prima del primo multiarticolare", if the text has one, goes on the one row it means). They are not work sets: never count them in "sets". Only where the trainer asks for them: never add ramp-up sets to other rows. Otherwise "warmupSets": null.
- "notes": only what the trainer wrote for that exercise beyond its name and numbers (technique, tempo, bench angle, "versione avanzata"), in ${lang}; null when nothing. Never describe the exercise or repeat its name.
- "doubt": one short sentence in ${lang} when something is unclear or approximated (an unreadable number, an exercise matched to a similar one, a technique the app cannot track such as a drop set, rest-pause or a circuit timed by the clock); null otherwise. Plain words for the person: never name JSON fields (no "repsMin", "perSide"). A per-side count, a pyramid or ramp-up sets alone are not a doubt.
Instructions the trainer writes once for many rows (for example, if the text says "recuperi 2-3' sui fondamentali, 60-90" il resto" or "tutto a 3 serie") apply to each row they cover; never invent one the text does not contain: set each row's value from them, the range's upper end when a range is given (and say so in "doubt" only if unsure which rows they cover).
Days: keep the trainer's names (e.g. "A", "Scheda B — Tirata"); "weekday" (1 = Monday) only if the trainer or the person's note says which day.
"explanation" in ${lang}: 2-4 short sentences addressed to the person, saying what you understood (days, how many exercises, anything you approximated) and asking them to check it.
Reply with ONE JSON object only, no prose, matching:
{"explanation": string, "program": {"name": string, "goal": string|null, "weeks": number|null, "notes": string|null, "days": [{"name": string, "weekday": 1-7|null, "exercises": [{"source": string, "exerciseId": number|null, "newExercise": {"name": string, "aliases": string[], "kind": "pesi"|"corpo_libero"|"cardio", "pattern": string|null, "muscles": string[], "equipment": string[], "compound": boolean, "timed": boolean, "sided": boolean}|null, "sets": number|null, "repsMin": number|null, "repsMax": number|null, "restSec": number|null, "targetLoadKg": number|null, "durationMin": number|null, "distanceKm": number|null, "perSide": boolean, "scheme": string|null, "warmupSets": number|null, "supersetWithNext": boolean, "notes": string|null, "doubt": string|null}]}]}}`

export function importMessages(text: string, note: string | null): ChatMessage[] {
  const all = catalog()
  const list = all.map((e) => ({
    id: e.id,
    name: e.name,
    ...(e.aliases.length > 0 && { aka: e.aliases }),
    kind: e.kind,
    pattern: e.pattern,
    muscles: e.muscles,
    equipment: e.equipment,
    ...(e.timed && { timed: true }),
    ...(e.sided && { sided: true }),
  }))
  return [
    { role: 'system', content: importSystem(replyLanguage()) },
    {
      role: 'user',
      content: [
        'Copy this training program into the app.',
        note ? `The person adds: "${note}"` : null,
        `EXERCISES: ${JSON.stringify(list)}`,
        `VOCABULARY: ${JSON.stringify(vocabulary(all))}`,
        `PROGRAM TEXT (from the PDF):\n"""\n${text}\n"""`,
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
  ]
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

/*
  The numbers the app derives itself rather than trusting the model: a pyramid's reps set by set (and
  from them sets and range) and reps per side, doubled only for an exercise the app
  counts as sided (its reps are the total of both sides); on any other the count stays one side's and
  the notes say so. And a held position the model left without seconds ("Plank 3x40\""): its seconds
  from the line as written.
*/
type Facts = { scheme?: string | null; perSide?: boolean; sided?: boolean; timed?: boolean; source?: string; sets?: number | null }
// Seconds written after a number: 40", 40″, 40'', 40s, 40 sec (not 2' = minutes).
const SECONDS = /(\d+)\s*(?:"|″|''|s\b|sec)/g
// Reps written per side: "10/10", "10+10", "10 per gamba", "x lato". The model also says so for a one-side
// exercise whose line has none ("curl concentrato 12-10-8"): the line decides.
const PER_SIDE = /\d\s*[/+]\s*\d|\bper\s+(?:lato|gamba|braccio)|\bx\s*lato|\beach\b|\bper side\b/i

export function prescription(r: { repsMin?: number | null; repsMax?: number | null; notes?: string | null }, f: Facts = {}) {
  const { scheme = null, perSide = false, sided = false, timed = false, source = '', sets = null } = f
  let { repsMin = null, repsMax = null, notes = null } = r
  let repsBySet: number[] | null = null
  if (timed && repsMin == null && repsMax == null) {
    // The first seconds on the line are the hold (a rest, when written, comes after it).
    const held = [...source.matchAll(SECONDS)][0]
    if (held) repsMin = repsMax = Number(held[1])
  }
  const steps = (scheme?.match(/\d+/g) ?? []).map(Number)
  if (scheme && steps.length >= 2) {
    // "4 serie 12-10-8": the last number again for the sets the scheme leaves out.
    repsBySet = steps.concat(Array<number>(Math.max(0, (sets ?? 0) - steps.length)).fill(steps.at(-1)!))
    repsMin = Math.min(...steps)
    repsMax = Math.max(...steps)
    // The scheme is in the numbers now: the notes keep only the trainer's words around it.
    const rest = notes?.replace(scheme, '').replace(/^[\s·,;-]+|[\s·,;-]+$/g, '')
    notes = rest || null
  }
  if (perSide && sided) {
    repsMin = repsMin && repsMin * 2
    repsMax = repsMax && repsMax * 2
    repsBySet = repsBySet && repsBySet.map((n) => n * 2)
  } else if (perSide) notes = [coachText().importPerSide, notes].filter(Boolean).join(' · ')
  return { repsMin, repsMax, repsBySet, notes }
}

// A new exercise's name holds no bench angle ("Croci alla panca inclinata 30° con manubri"): that is the bench's setting.
const withoutAngle = (name: string) =>
  name
    .replace(/\s*(?:a\s+)?\d+\s*(?:°|º|gradi\b)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()

/*
  The code checks the model's matches with the catalog's names and other names (shared/exercise-names.ts):
  - a line that names a catalog exercise more fully than the model's pick is that exercise ("spinte ai cavi"
    is Spinte ai cavi, not the Croci ai cavi the model picked; "curl concentrato man." is Curl concentrato,
    not Curl con manubri). A single word is not enough to overrule the model, nor a line that names the
    model's pick as something else (a circuit: "burpees 10, mountain climber 30\"" stays Burpees).
  - a "new" exercise that is another name of a catalog one ("Glute bridge" = Ponte glutei) is that one.
*/
type CatalogRow = ReturnType<typeof catalog>[number]
function recognise(line: string, picked: CatalogRow, all: CatalogRow[]) {
  const byLine = findExercise(line, all)
  if (!byLine || byLine.exercise.id === picked.id || byLine.score < 2) return null
  return byLine.score > nameScore(nameTokens(line), picked) && refines(line, byLine.exercise, picked) ? byLine.exercise : null
}

export function validateImport(out: z.infer<typeof importOutput>) {
  const problems: Problem[] = []
  const all = catalog()
  const byId = new Map(all.map((e) => [e.id, e]))
  const byName = new Map(all.map((e) => [norm(e.name), e.id]))
  const fresh = new Map<string, NewExercise>()
  const unknown: number[] = []
  let missing = 0

  const days = out.program.days.map((d) => ({
    name: d.name,
    weekday: d.weekday ?? null,
    exercises: d.exercises.flatMap((r): ImportRow[] => {
      let id: number | null = null
      let doubt = r.doubt || null
      const line = r.source || r.newExercise?.name || ''
      if (r.exerciseId != null) {
        const picked = byId.get(r.exerciseId)
        if (picked) {
          const better = recognise(line, picked, all)
          id = better?.id ?? picked.id
          // The model's doubt about its own (wrong) pick no longer applies.
          if (better && doubt?.toLowerCase().includes(picked.name.toLowerCase())) doubt = null
        } else unknown.push(r.exerciseId)
      } else if (r.newExercise) {
        // A "new" exercise the catalog already has (by name or another name) is that one; the same new one twice is one.
        const name = withoutAngle(r.newExercise.name)
        const key = norm(name)
        id = byName.get(key) ?? sameExercise(name, line, all)?.id ?? fresh.get(key)?.id ?? null
        if (id == null) {
          const made = { ...r.newExercise, name, id: -(fresh.size + 1) }
          fresh.set(key, made)
          id = made.id
        }
      } else missing++
      if (id == null) return []
      const { source, doubt: _d, perSide, scheme, newExercise: _, exerciseId: __, ...rx } = r
      const ex = id < 0 ? [...fresh.values()].find((f) => f.id === id) : byId.get(id)
      const facts = { scheme, perSide: perSide && (!source || PER_SIDE.test(source)), sided: !!ex?.sided, timed: !!ex?.timed, source, sets: rx.sets }
      return [{ ...setReps({ ...rx, ...prescription(rx, facts) }), exerciseId: id, minLevel: 1, maxLevel: 3, source, doubt }]
    }),
  }))
  if (unknown.length)
    problems.push({
      fix: `Unknown exerciseId(s): ${unknown.join(', ')}. Use only ids from EXERCISES, or exerciseId null with newExercise.`,
      note: coachText().problems.unknownExercises(unknown.length),
    })
  if (missing)
    problems.push({ fix: `${missing} exercise row(s) have neither exerciseId nor newExercise.`, note: coachText().problems.unknownExercises(missing) })
  if (days.some((d) => !d.exercises.length)) problems.push({ fix: 'A day has no exercises left.', note: coachText().problems.importEmptyDay })

  const draft: ImportDraft = {
    imported: true,
    name: out.program.name,
    goal: out.program.goal ?? null,
    weeks: out.program.weeks ?? null,
    notes: out.program.notes ?? null,
    days,
    newExercises: [...fresh.values()],
    estimatedMinutes: [],
    noAlternative: [],
  }
  return { draft, problems, warnings: [] as string[] }
}

// The same loop as the coach's own drafts (generation.ts), with the copy's own check.
export function generateImport(messages: ChatMessage[], opts: { fetchFn?: typeof fetch; timeoutMs?: number } = {}) {
  return askForDraft(
    messages,
    (raw) => {
      const parsed = importOutput.parse(raw)
      return { ...validateImport(parsed), explanation: parsed.explanation }
    },
    { ...opts, thinking: false, maxTokens: 12000 },
  )
}

const run = (messages: ChatMessage[], request: string | null) =>
  startInBackground({ kind: 'scheda', origin: 'importazione', request, sent: messages }, () => generateImport(messages))

// The chat follows an import like any other draft, in a conversation of its own: what the person asked, then a card for the draft.
function inChat(asked: string, p: { id: number }) {
  const chatId = newChat()
  db.insert(coachMessages).values({ userId: uid(), chatId, role: 'user', kind: 'action', content: asked }).run()
  db.insert(coachMessages).values({ userId: uid(), chatId, role: 'assistant', kind: 'proposal', proposalId: p.id, content: coachText().importStarted }).run()
}

/** The program text read from a PDF on the phone (the file itself never reaches the server). */
export function startImport(text: string, note: string | null) {
  const row = run(importMessages(text, note), note)
  inChat(note ? `${coachText().importAction}: ${note}` : coachText().importAction, row)
  return row
}

/**
 * "No, it's not right": the same conversation plus what the person says is wrong, for a corrected
 * draft. The old draft is set aside; asking again (no correction) is how a failed import is retried.
 */
export function correctImport(p: AiProposal, correction: string | null) {
  const sent = (p.sent ?? []) as ChatMessage[]
  const messages: ChatMessage[] =
    correction && p.reply
      ? [
          ...sent,
          { role: 'assistant', content: p.reply },
          { role: 'user', content: `The person checked your copy and says: "${correction}". Fix it and reply with the full corrected JSON.` },
        ]
      : sent
  const row = run(messages, correction ?? p.request)
  // A correction is a new turn of the chat; a retry moves the old card to the new draft.
  if (correction) inChat(coachText().importCorrection(correction), row)
  else
    db.update(coachMessages)
      .set({ proposalId: row.id })
      .where(and(eq(coachMessages.userId, uid()), eq(coachMessages.proposalId, p.id)))
      .run()
  db.update(aiProposals)
    .set({ status: 'scartata', updatedAt: sql`(unixepoch())` })
    .where(and(eq(aiProposals.userId, uid()), eq(aiProposals.id, p.id)))
    .run()
  return row
}

/** Approved: the new exercises join the person's catalog, then the program is made and becomes the active one. */
export function applyImport(d: ImportDraft) {
  const ids = new Map<number, number>()
  // Matched as validateImport does (case and spaces), in JS: SQLite's lower() ignores accented letters.
  const byName = new Map(catalog().map((e) => [norm(e.name), e.id]))
  for (const n of d.newExercises) {
    const { id: temp, ...fields } = n
    const id =
      byName.get(norm(n.name)) ??
      db
        .insert(exercises)
        .values({ ...fields, pattern: fields.pattern ?? null, userId: uid() })
        .returning()
        .get().id
    ids.set(temp, id)
  }
  const days = d.days.map((day) => ({
    name: day.name,
    weekday: day.weekday,
    exercises: day.exercises.map(({ source: _, doubt: __, ...row }) => ({
      ...row,
      exerciseId: row.exerciseId < 0 ? ids.get(row.exerciseId)! : row.exerciseId,
    })),
  }))
  return createProgram({ name: d.name, goal: d.goal, weeks: d.weeks, notes: d.notes, days }, 'pt', true).id
}
