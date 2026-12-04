import { z } from 'zod'
import { and, eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { exercises, trainingPrograms, type UserProfile } from '../db/schema'
import { createProgram, loadProgram, programExerciseInput, writeDays, type ProgramInput } from '../training'
import {
  LEVELS,
  LEVEL_LABELS,
  alternativesFor,
  doableWith,
  estimateMinutes,
  levelMinutes,
  setReps,
  withoutIds,
  type Level,
  type Place,
} from '../../shared/training'
import { placesOf } from './context'
import { uid } from '../auth/user'
import { coachText, type Problem } from './texts'

export const trainingOutput = z.object({
  explanation: z.string().min(1),
  program: z.object({
    name: z.string().min(1),
    goal: z.string().nullish(),
    weeks: z.number().int().min(1).max(52).nullish(),
    notes: z.string().nullish(),
    days: z
      .array(
        z.object({
          name: z.string().min(1),
          weekday: z.number().int().min(1).max(7).nullish(),
          exercises: z.array(programExerciseInput.extend({ exerciseId: z.number().int() })).min(1),
        }),
      )
      .min(1),
  }),
})

export type TrainingOutput = z.infer<typeof trainingOutput>
// estimatedMinutes[day] = minutes of the corto/medio/lungo versions. noAlternative: exercises that can't be
// done at one of the person's places and have no swap there (the app words and groups them; drafts made
// before 2026-11-09 carry them as Italian warnings instead).
export type TrainingDraft = ProgramInput & { estimatedMinutes: Record<Level, number>[]; noAlternative?: { place: Place; exercise: string }[] }

// `lang`: the language of every text the person reads (names, notes, explanation).
export const trainingSystem = (
  lang: string,
) => `You are a strength & conditioning coach building a training program inside a personal app. Write every text the person reads (program name, goal, day names, cardioType, notes, explanation) in ${lang}.
Hard rules:
- Use ONLY exercises from the EXERCISES list, referenced by numeric "exerciseId". Never invent ids.
- At most trainingDaysPerWeek days.
- Read sessionNotes in CONTEXT (the user's notes after recent workouts): an exercise they skipped, cannot do or asked to swap must not come back unchanged; pick another exercise for the same movement.
- Every day comes in THREE versions so the person can pick by the time they have: 1 = corto, 2 = medio, 3 = lungo, with time budgets in PERSON.profile.levelMinutes (count ~45 s per set plus rest, plus ~10 min for warm-up and cool-down). Versions are NESTED: medio = corto + more, lungo = medio + more. Mark each exercise row with "minLevel"/"maxLevel": the core of the day is 1-3 (in every version), accessories 2-3, extra volume 3-3. Most rows end at maxLevel 3. A row can repeat with different values per version, but the ranges of the same exercise must NOT overlap (e.g. a run of 20 min 1-1, 35 min 2-2, 55 min 3-3; never 2-3 together with 3-3). Corto must still be a complete, useful session.
- The app adds a warm-up and a cool-down to every day by itself (dynamic drills and stretches for that day's movements): never add warm-up, mobility or stretching rows.
- Places: PERSON.profile.trainingPlaces with equipmentByPlace (gym = everything). Each exercise in EXERCISES lists the places where it can be done and its movement "pattern". Choose exercises for the person's main place (the first one); when the person trains elsewhere the app automatically swaps each exercise for one with the same pattern available there, so prefer patterns that have options in all their places. Running needs no equipment.
- Respect injuries and limitations: avoid exercises that load an injured area, prefer safe alternatives, and mention it in notes.
- Notes are read by the person: name exercises by their name, never by exerciseId or any other id.
- Match experience: beginners get few compound lifts, moderate volume, 8-12 reps, RPE 6-8; intermediate/advanced more volume and specificity.
- Weights/bodyweight: give sets, repsMin, repsMax, restSec; for exercises marked "timed" (held positions like plank) repsMin/repsMax are SECONDS held (e.g. 30-45); for exercises marked "sided" (one side at a time: side plank, lunges, single-leg work) reps and seconds are the TOTAL for both sides (12 = 6 per side; 30 s = 15 s per side); other one-arm/one-leg exercises (e.g. one-arm dumbbell row) count reps per side; targetLoadKg only when recentLifts justify it (otherwise null: the app's progression handles loads). "repsBySet": reps set by set only for a pyramid (e.g. [12, 10, 8]; sets and the range then follow from it), otherwise null. "warmupSets": ramp-up sets before the work sets (1-3, on the first heavy compound lift of a day) or null; the app suggests their loads. "supersetWithNext": true on a row done in a superset with the next row (they alternate set by set, resting only after the round; true on the first two of three for a giant set), only when the person asks for supersets or the program already has them; otherwise false. When editing a program, keep repsBySet, warmupSets and supersetWithNext as they are unless asked.
- Cardio: give durationMin and/or distanceKm, cardioType (e.g. ${lang === 'English' ? '"easy run", "intervals 6x400 m"' : '"fondo lento", "ripetute 6x400 m"'}), hrZone 1-5 and targetPace ("m:ss/km") when sensible. Weekly running volume must not grow more than 10% from recent weeks.
- Balance muscle groups across the week (push/pull/legs/core), alternate hard and easy days, give each day a clear name in ${lang} and a suggested weekday (1 = Monday) with rest days between hard sessions.
- Write "explanation" in ${lang}, 4-8 short sentences: structure, progression, how it fits the goal and limits. No medical claims.
Reply with ONE JSON object only, no prose, matching:
{"explanation": string, "program": {"name": string, "goal": string, "weeks": number, "notes": string, "days": [{"name": string, "weekday": 1-7, "exercises": [{"exerciseId": number, "sets": number|null, "repsMin": number|null, "repsMax": number|null, "repsBySet": number[]|null, "warmupSets": number|null, "supersetWithNext": boolean, "targetLoadKg": number|null, "restSec": number|null, "durationMin": number|null, "distanceKm": number|null, "targetPace": string|null, "hrZone": number|null, "cardioType": string|null, "notes": string|null, "minLevel": 1-3, "maxLevel": 1-3}]}]}}`

export function validateTraining(out: TrainingOutput, profile: UserProfile) {
  const problems: Problem[] = []
  const warnings: string[] = []
  const say = coachText().problems
  const levelName = (l: Level) => coachText().levels[l]
  const noAlternative: NonNullable<TrainingDraft['noAlternative']> = []
  const all = db.select().from(exercises).where(eq(exercises.userId, uid())).all()
  const catalog = new Map(all.map((e) => [e.id, e]))
  const ids = [...new Set(out.program.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)))]
  const unknown = ids.filter((id) => !catalog.has(id))
  if (unknown.length)
    problems.push({ fix: `Unknown exerciseId(s): ${unknown.join(', ')}. Use only ids from EXERCISES.`, note: say.unknownExercises(unknown.length) })

  // Every exercise must be doable somewhere; where it is not, the app needs an alternative.
  const places = placesOf(profile)
  for (const id of ids) {
    const e = catalog.get(id)
    if (!e) continue
    const missingAt = places.filter((p) => !doableWith(e, p.available))
    if (missingAt.length === places.length)
      problems.push({ fix: `"${e.name}" cannot be done in any of the person's places (needs ${e.equipment.join(', ')}).`, note: say.notDoable(e.name) })
    else for (const p of missingAt) if (!alternativesFor(e, all, p.available).length) noAlternative.push({ place: p.place, exercise: e.name })
  }
  if (out.program.days.length > profile.trainingDaysPerWeek)
    problems.push({
      fix: `${out.program.days.length} days but the person trains at most ${profile.trainingDaysPerWeek} days a week.`,
      note: say.tooManyDays(out.program.days.length, profile.trainingDaysPerWeek),
    })

  const days = out.program.days
    .map((d) => ({ ...d, exercises: d.exercises.filter((e) => catalog.has(e.exerciseId)).map((e) => ({ ...setReps(e), notes: withoutIds(e.notes ?? null) })) }))
    .filter((d) => d.exercises.length)
  for (const d of days) {
    for (const e of d.exercises)
      if (e.minLevel > e.maxLevel) problems.push({ fix: `Day "${d.name}": a row has minLevel > maxLevel.`, note: say.levelsSwapped(d.name) })
    // The same exercise twice in one version means doing it twice (e.g. two runs in "lungo").
    for (const { value: level } of LEVELS) {
      const seen = new Set<number>()
      for (const e of d.exercises.filter((x) => x.minLevel <= level && level <= x.maxLevel)) {
        if (seen.has(e.exerciseId))
          problems.push({
            fix: `Day "${d.name}": exercise ${e.exerciseId} appears twice in version ${level}. Rows of the same exercise must have non-overlapping minLevel/maxLevel.`,
            note: say.twice(d.name, coachText().levels[level], catalog.get(e.exerciseId)!.name),
          })
        seen.add(e.exerciseId)
      }
    }
  }

  const kinds = new Map(all.map((e) => [e.id, e.kind]))
  const budget = levelMinutes(profile.sessionMinutes)
  const estimatedMinutes = days.map((d) => {
    const est = { 1: 0, 2: 0, 3: 0 } as Record<Level, number>
    for (const { value: level } of LEVELS) {
      est[level] = estimateMinutes(d, kinds, level)
      const rows = d.exercises.filter((e) => e.minLevel <= level && level <= e.maxLevel)
      if (!rows.length)
        problems.push({
          fix: `Day "${d.name}" has no exercises in the ${LEVEL_LABELS[level]} version (level ${level}).`,
          note: say.emptyLevel(d.name, levelName(level)),
        })
      else if (est[level] < budget[level] * 0.6)
        problems.push({
          fix: `Day "${d.name}", ${LEVEL_LABELS[level]} version (level ${level}): only ~${est[level]} min for a budget of ${budget[level]}. Versions are nested: keep core rows at 1-3 and add rows at 2-3 and 3-3.`,
          note: say.tooShort(d.name, levelName(level), est[level], budget[level]),
        })
      else if (est[level] > budget[level] * 1.25)
        problems.push({
          fix: `Day "${d.name}", ${LEVEL_LABELS[level]} version (level ${level}): ~${est[level]} min, budget ${budget[level]}. Move rows to higher levels or cut sets.`,
          note: say.tooLong(d.name, levelName(level), est[level], budget[level]),
        })
      else if (est[level] > budget[level]) warnings.push(coachText().overBudget(d.name, coachText().levels[level], est[level], budget[level]))
    }
    if (est[2] < est[1] || est[3] < est[2])
      problems.push({
        fix: `Day "${d.name}": a longer version is shorter than a shorter one (${est[1]}/${est[2]}/${est[3]} min). Versions must be nested.`,
        note: say.notNested(d.name, est[1], est[2], est[3]),
      })
    return est
  })

  const draft: TrainingDraft = {
    name: out.program.name,
    goal: out.program.goal ?? null,
    weeks: out.program.weeks ?? null,
    notes: withoutIds(out.program.notes ?? null),
    days: days.map((d) => ({ name: d.name, weekday: d.weekday ?? null, exercises: d.exercises })),
    estimatedMinutes,
    noAlternative,
  }
  return { draft, problems, warnings }
}

/**
 * Approving a program draft. A new program is created and made active; a draft that edits a program
 * (`targetId`, asked from that program's "Chiedi al coach") updates it in place instead: same program,
 * same active state, and its days keep their ids (and so their past sessions) when the draft keeps
 * them, matched by name, else by position. If that program is gone, the draft becomes a new one.
 */
export function applyTraining(d: TrainingDraft, targetId?: number | null) {
  const { estimatedMinutes: _, noAlternative: __, ...input } = d
  const target = targetId ? loadProgram(targetId) : null
  if (!target) return createProgram(input, 'ai', true).id
  const taken = new Set<number>()
  const claim = (id: number | undefined) => (id != null && !taken.has(id) ? (taken.add(id), id) : null)
  const byName = input.days.map((day) => claim(target.days.find((old) => old.name === day.name)?.id))
  const days = input.days.map((day, i) => ({ ...day, id: byName[i] ?? claim(target.days[i]?.id) }))
  const { days: _days, ...fields } = input
  db.transaction((tx) => {
    tx.update(trainingPrograms)
      .set({ ...fields, updatedAt: sql`(unixepoch())` })
      .where(and(eq(trainingPrograms.userId, uid()), eq(trainingPrograms.id, target.program.id)))
      .run()
    writeDays(tx, target.program.id, days)
  })
  return target.program.id
}

// A program as the coach gets it to edit: every row with all its numbers, so what is not asked to change can stay as it is.
export function programToEdit(id: number) {
  const full = loadProgram(id)
  if (!full) return null
  const { program, days } = full
  return {
    name: program.name,
    goal: program.goal,
    weeks: program.weeks,
    notes: program.notes,
    days: days.map((d) => ({
      name: d.name,
      weekday: d.weekday,
      exercises: d.exercises.map((e) => ({
        exerciseId: e.exerciseId,
        name: e.exercise.name,
        sets: e.sets,
        repsMin: e.repsMin,
        repsMax: e.repsMax,
        repsBySet: e.repsBySet,
        warmupSets: e.warmupSets,
        supersetWithNext: e.supersetWithNext,
        targetLoadKg: e.targetLoadKg,
        restSec: e.restSec,
        durationMin: e.durationMin,
        distanceKm: e.distanceKm,
        targetPace: e.targetPace,
        hrZone: e.hrZone,
        cardioType: e.cardioType,
        notes: e.notes,
        minLevel: e.minLevel,
        maxLevel: e.maxLevel,
      })),
    })),
  }
}
