import { z } from 'zod'
import { and, asc, desc, eq, inArray, isNotNull, ne, sql } from 'drizzle-orm'
import { db } from './db/client'
import { exercises, programDays, programExercises, trainingPrograms, workoutSessions, workoutSets } from './db/schema'
import type { Tx } from './db/client'
import { weekdayOf } from '../shared/nutrition'
import { setReps } from '../shared/training'
import { uid } from './auth/user'
import { serverToday } from './profile'

/*
  Makes a program the active one: the one active until now ends today (activeUntil), the new one starts
  today (activeSince). Activating the program already active changes nothing, so its weeks keep counting.
*/
export function activateProgram(tx: Tx, id: number, today = serverToday()) {
  tx.update(trainingPrograms)
    .set({ isActive: false, activeUntil: today })
    .where(and(eq(trainingPrograms.userId, uid()), eq(trainingPrograms.isActive, true), ne(trainingPrograms.id, id)))
    .run()
  tx.update(trainingPrograms)
    .set({ isActive: true, activeSince: today, activeUntil: null })
    .where(and(eq(trainingPrograms.userId, uid()), eq(trainingPrograms.id, id), eq(trainingPrograms.isActive, false)))
    .run()
}

const posInt = z.number().int().positive()
const optNum = z.number().min(0).nullish()

export const programExerciseInput = z.object({
  exerciseId: posInt,
  sets: z.number().int().min(1).max(20).nullish(),
  // Seconds for held positions (exercises.timed), hence the high cap.
  repsMin: z.number().int().min(1).max(600).nullish(),
  repsMax: z.number().int().min(1).max(600).nullish(),
  // A pyramid ("12-10-8"): one number per set; sets and range follow from it (setReps()).
  repsBySet: z.array(z.number().int().min(1).max(600)).max(20).nullish(),
  // Ramp-up sets before the work sets, suggested on the session card.
  warmupSets: z.number().int().min(0).max(5).nullish(),
  // Done alternating with the next row, resting after the round (a superset; chained rows = a giant set).
  supersetWithNext: z.boolean().default(false),
  targetLoadKg: optNum,
  targetRpe: z.number().min(1).max(10).nullish(),
  restSec: z.number().int().min(0).max(900).nullish(),
  durationMin: optNum,
  distanceKm: optNum,
  targetPace: z.string().trim().max(20).nullish(),
  hrZone: z.number().int().min(1).max(5).nullish(),
  cardioType: z.string().trim().max(60).nullish(),
  notes: z.string().trim().max(500).nullish(),
  // Which versions of the day include this row (1 corto, 2 medio, 3 lungo).
  minLevel: z.number().int().min(1).max(3).default(1),
  maxLevel: z.number().int().min(1).max(3).default(3),
})

export const programInput = z.object({
  name: z.string().trim().min(1),
  goal: z.string().trim().max(200).nullish(),
  weeks: z.number().int().min(1).max(52).nullish(),
  notes: z.string().trim().max(2000).nullish(),
  days: z
    .array(
      z.object({
        // Present when editing an existing day: keeps the link from past sessions.
        id: posInt.nullish(),
        name: z.string().trim().min(1),
        weekday: z.number().int().min(1).max(7).nullish(),
        exercises: z.array(programExerciseInput),
      }),
    )
    .min(1),
})

export type ProgramInput = z.infer<typeof programInput>

export const missingExercises = (ids: number[]) => {
  const wanted = [...new Set(ids)]
  if (!wanted.length) return false
  const found = db
    .select({ id: exercises.id })
    .from(exercises)
    .where(and(eq(exercises.userId, uid()), inArray(exercises.id, wanted)))
    .all()
  return found.length !== wanted.length
}

// Write days and their exercises. Days keep their id when given one; missing days are removed.
export function writeDays(tx: Tx, programId: number, days: ProgramInput['days']) {
  const existing = new Set(
    tx
      .select({ id: programDays.id })
      .from(programDays)
      .where(eq(programDays.programId, programId))
      .all()
      .map((d) => d.id),
  )
  const kept = days.flatMap((d) => (d.id && existing.has(d.id) ? [d.id] : []))
  const gone = [...existing].filter((id) => !kept.includes(id))
  if (gone.length) tx.delete(programDays).where(inArray(programDays.id, gone)).run()

  days.forEach((d, position) => {
    const values = { name: d.name, weekday: d.weekday ?? null, position }
    let dayId: number
    if (d.id && existing.has(d.id)) {
      dayId = d.id
      tx.update(programDays).set(values).where(eq(programDays.id, dayId)).run()
      tx.delete(programExercises).where(eq(programExercises.dayId, dayId)).run()
    } else {
      dayId = tx
        .insert(programDays)
        .values({ ...values, userId: uid(), programId })
        .returning()
        .get().id
    }
    if (d.exercises.length)
      tx.insert(programExercises)
        .values(
          d.exercises.map((e, i, all) => ({
            ...setReps(e),
            warmupSets: e.warmupSets || null,
            // The last row has no next one to pair with.
            supersetWithNext: !!e.supersetWithNext && i < all.length - 1,
            userId: uid(),
            dayId,
            position: i,
          })),
        )
        .run()
  })
}

export function createProgram(input: ProgramInput, source: 'manuale' | 'ai' | 'pt' = 'manuale', activate?: boolean) {
  return db.transaction((tx) => {
    const hasActive = tx
      .select({ id: trainingPrograms.id })
      .from(trainingPrograms)
      .where(and(eq(trainingPrograms.userId, uid()), eq(trainingPrograms.isActive, true)))
      .get()
    const makeActive = activate ?? !hasActive
    const { days, ...rest } = input
    const row = tx
      .insert(trainingPrograms)
      .values({ ...rest, userId: uid(), source })
      .returning()
      .get()
    if (makeActive) activateProgram(tx, row.id)
    writeDays(tx, row.id, days)
    return makeActive ? { ...row, isActive: true, activeSince: serverToday() } : row
  })
}

export const activeProgramId = () =>
  db
    .select({ id: trainingPrograms.id })
    .from(trainingPrograms)
    .where(and(eq(trainingPrograms.userId, uid()), eq(trainingPrograms.isActive, true)))
    .get()?.id ?? null

const exerciseFields = {
  name: exercises.name,
  kind: exercises.kind,
  compound: exercises.compound,
  timed: exercises.timed,
  media: exercises.media,
  pattern: exercises.pattern,
  muscles: exercises.muscles,
  equipment: exercises.equipment,
}

// A program with ordered days and exercises (joined with the exercise catalog).
export function loadProgram(programId: number) {
  const program = db
    .select()
    .from(trainingPrograms)
    .where(and(eq(trainingPrograms.userId, uid()), eq(trainingPrograms.id, programId)))
    .get()
  if (!program) return null
  const days = db.select().from(programDays).where(eq(programDays.programId, programId)).orderBy(asc(programDays.position)).all()
  const items = days.length
    ? db
        .select({ item: programExercises, exercise: exerciseFields })
        .from(programExercises)
        .innerJoin(exercises, eq(exercises.id, programExercises.exerciseId))
        .where(
          inArray(
            programExercises.dayId,
            days.map((d) => d.id),
          ),
        )
        .orderBy(asc(programExercises.position))
        .all()
    : []
  return {
    program,
    days: days.map((d) => ({
      id: d.id,
      name: d.name,
      weekday: d.weekday,
      exercises: items.filter((i) => i.item.dayId === d.id).map((i) => ({ ...i.item, exercise: i.exercise })),
    })),
  }
}

export type LoadedProgram = NonNullable<ReturnType<typeof loadProgram>>

/**
 * Which day of the program to do on `date`: the one planned for that weekday, otherwise
 * the one after the last day trained (rotation), otherwise the first.
 */
export function suggestedDay(full: LoadedProgram, date: string) {
  if (!full.days.length) return null
  const byWeekday = full.days.find((d) => d.weekday === weekdayOf(date))
  if (byWeekday) return byWeekday
  const last = db
    .select({ dayId: workoutSessions.programDayId })
    .from(workoutSessions)
    .where(
      and(
        eq(workoutSessions.userId, uid()),
        inArray(
          workoutSessions.programDayId,
          full.days.map((d) => d.id),
        ),
        sql`${workoutSessions.date} < ${date}`,
        // A preview never started was not trained.
        isNotNull(workoutSessions.startedAt),
      ),
    )
    .orderBy(desc(workoutSessions.date), desc(workoutSessions.id))
    .get()
  const idx = last ? full.days.findIndex((d) => d.id === last.dayId) : -1
  return full.days[(idx + 1) % full.days.length] ?? full.days[0]!
}

// Sets of the most recent other session that included this exercise.
export function lastPerformance(exerciseId: number, excludeSessionId?: number) {
  const session = db
    .select({ id: workoutSessions.id, date: workoutSessions.date, rpe: workoutSessions.rpe })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .where(and(eq(workoutSets.userId, uid()), eq(workoutSets.exerciseId, exerciseId), excludeSessionId ? ne(workoutSessions.id, excludeSessionId) : undefined))
    .orderBy(desc(workoutSessions.date), desc(workoutSessions.id))
    .get()
  if (!session) return null
  const sets = db
    .select()
    .from(workoutSets)
    .where(and(eq(workoutSets.sessionId, session.id), eq(workoutSets.exerciseId, exerciseId)))
    .orderBy(asc(workoutSets.id))
    .all()
  return { date: session.date, rpe: session.rpe, sets }
}

// lastPerformance of every exercise done at least once, by exercise id: what a session opened with no
// connection shows as "last time" (GET /training/offline).
export function lastPerformances() {
  const latest = new Map<number, { id: number; date: string; rpe: number | null }>()
  const rows = db
    .selectDistinct({ exerciseId: workoutSets.exerciseId, id: workoutSessions.id, date: workoutSessions.date, rpe: workoutSessions.rpe })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .where(eq(workoutSets.userId, uid()))
    .orderBy(desc(workoutSessions.date), desc(workoutSessions.id))
    .all()
  for (const r of rows) if (!latest.has(r.exerciseId)) latest.set(r.exerciseId, r)
  const sessionIds = [...new Set([...latest.values()].map((s) => s.id))]
  const sets = sessionIds.length ? db.select().from(workoutSets).where(inArray(workoutSets.sessionId, sessionIds)).orderBy(asc(workoutSets.id)).all() : []
  return Object.fromEntries(
    [...latest].map(([exerciseId, s]) => [
      String(exerciseId),
      { date: s.date, rpe: s.rpe, sets: sets.filter((x) => x.sessionId === s.id && x.exerciseId === exerciseId) },
    ]),
  )
}
