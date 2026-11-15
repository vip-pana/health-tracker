import { and, asc, eq, gte, lte, sql } from 'drizzle-orm'
import { db } from './db/client'
import { exercises, programDays, workoutSessions, workoutSets } from './db/schema'
import { getProfile } from './profile'
import { lastPerformance, loadProgram } from './training'
import { addDays } from '../shared/nutrition'
import { activityOf, alternativesFor, doableWith, equipmentAt, inLevel, nextWeekKmCap, progression, resolveDay, type Level } from '../shared/training'
import { routinesFor } from '../shared/routines'
import { uid } from './auth/user'

const mineSession = (id: number) => and(eq(workoutSessions.userId, uid()), eq(workoutSessions.id, id))

const kmBetween = (from: string, to: string) =>
  db
    .select({ km: sql<number | null>`sum(${workoutSets.distanceKm})` })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .where(and(eq(workoutSets.userId, uid()), gte(workoutSessions.date, from), lte(workoutSessions.date, to)))
    .get()?.km ?? 0

// Everything the session screen needs: the day's exercises for the chosen length, swapped for what
// can be done at this place, with targets, last time and the next step.
export function sessionView(id: number) {
  const session = db.select().from(workoutSessions).where(mineSession(id)).get()
  if (!session) return null
  const sets = db.select().from(workoutSets).where(eq(workoutSets.sessionId, id)).orderBy(asc(workoutSets.id)).all()
  const catalog = db.select().from(exercises).where(eq(exercises.userId, uid())).all()
  const byId = new Map(catalog.map((e) => [e.id, e]))
  const available = session.place ? equipmentAt(session.place, getProfile()?.equipmentByPlace ?? {}) : null
  const level = session.level as Level

  const day = session.programDayId
    ? db
        .select()
        .from(programDays)
        .where(and(eq(programDays.userId, uid()), eq(programDays.id, session.programDayId)))
        .get()
    : undefined
  const planned = day ? (loadProgram(day.programId)?.days.find((d) => d.id === day.id)?.exercises ?? []).filter((p) => inLevel(p, level)) : []

  const autos = resolveDay(
    planned.map((p) => byId.get(p.exerciseId)!),
    catalog,
    available,
  )
  const fromPlan = planned.map((target, i) => {
    const original = byId.get(target.exerciseId)!
    const chosen = byId.get(session.swaps[String(target.exerciseId)] ?? -1)
    const auto = autos[i]!
    const exercise = chosen ?? auto.exercise
    // What else would do the same job here (the planned one included, if it can be done).
    const alternatives = [original, ...alternativesFor(original, catalog, available)]
      .filter((e) => e.id !== exercise.id && doableWith(e, available))
      .map((e) => ({ id: e.id, name: e.name }))
    return {
      target,
      original: exercise.id === original.id ? null : { id: original.id, name: original.name },
      exercise,
      missing: !chosen && auto.missing,
      alternatives,
    }
  })
  // A free session of a cardio activity starts with that exercise ready to log.
  const activity = activityOf(session.activity)
  const activityExercise = activity && 'exercise' in activity ? catalog.find((e) => e.name === activity.exercise) : undefined
  const lead = activityExercise && !fromPlan.length ? [activityExercise.id] : []
  // Which card a set belongs to: its program slot when recorded; older sets (no slot) go to the
  // planned card doing that exercise, else they are off-plan.
  const slotOf = (s: (typeof sets)[number]) =>
    s.plannedExerciseId === 0 ? null : (s.plannedExerciseId ?? fromPlan.find((p) => p.exercise.id === s.exerciseId)?.target.exerciseId ?? null)
  // Anything logged off-plan (added during the session), one card per exercise.
  const extra = [...new Set([...lead, ...sets.filter((s) => slotOf(s) === null).map((s) => s.exerciseId)])].map((x) => ({
    target: null,
    original: null,
    exercise: byId.get(x)!,
    missing: false,
    alternatives: [] as { id: number; name: string }[],
  }))

  const weekKm = kmBetween(addDays(session.date, -7), addDays(session.date, -1))
  const items = [...fromPlan, ...extra].map((item) => {
    const { exercise, target } = item
    const last = lastPerformance(exercise.id, id)
    const suggestion =
      exercise.kind === 'cardio'
        ? null
        : progression(
            exercise.kind,
            exercise.compound,
            {
              sets: target?.sets ?? null,
              repsMin: target?.repsMin ?? null,
              repsMax: target?.repsMax ?? null,
              targetLoadKg: target?.targetLoadKg ?? null,
            },
            last?.sets ?? [],
            exercise.timed,
            last?.rpe ?? null,
          )
    return {
      ...item,
      last,
      suggestion,
      sets: sets.filter((s) => (target ? slotOf(s) === target.exerciseId : slotOf(s) === null && s.exerciseId === exercise.id)),
    }
  })

  // Warm-up and cool-down for a program day, from what will actually be done (swaps included).
  const routines = day
    ? routinesFor(
        items.filter((i) => !i.missing).map((i) => i.exercise),
        level,
      )
    : null

  return {
    session,
    items,
    routines,
    cardio: {
      lastWeekKm: Math.round(weekKm * 10) / 10,
      weekCapKm: nextWeekKmCap(weekKm),
    },
  }
}
