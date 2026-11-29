import { and, asc, eq, gte, lte, sql } from 'drizzle-orm'
import { db } from './db/client'
import { exercises, programDays, workoutSessions, workoutSets } from './db/schema'
import { getProfile } from './profile'
import { lastPerformance, loadProgram } from './training'
import { addDays } from '../shared/nutrition'
import { equipmentAt, inLevel, type Level } from '../shared/training'
import { buildSessionView } from '../shared/session-view'
import { uid } from './auth/user'

const mineSession = (id: number) => and(eq(workoutSessions.userId, uid()), eq(workoutSessions.id, id))

export const kmBetween = (from: string, to: string) =>
  db
    .select({ km: sql<number | null>`sum(${workoutSets.distanceKm})` })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .where(and(eq(workoutSets.userId, uid()), gte(workoutSessions.date, from), lte(workoutSessions.date, to)))
    .get()?.km ?? 0

// Everything the session screen needs: the day's exercises for the chosen length, swapped for what
// can be done at this place, with targets, last time and the next step (shared/session-view.ts).
export function sessionView(id: number) {
  const session = db.select().from(workoutSessions).where(mineSession(id)).get()
  if (!session) return null
  const day = session.programDayId
    ? db
        .select()
        .from(programDays)
        .where(and(eq(programDays.userId, uid()), eq(programDays.id, session.programDayId)))
        .get()
    : undefined
  return buildSessionView({
    // A day gone from the program leaves a session with no program day.
    session: day ? session : { ...session, programDayId: null },
    sets: db.select().from(workoutSets).where(eq(workoutSets.sessionId, id)).orderBy(asc(workoutSets.id)).all(),
    catalog: db.select().from(exercises).where(eq(exercises.userId, uid())).all(),
    available: session.place ? equipmentAt(session.place, getProfile()?.equipmentByPlace ?? {}) : null,
    planned: day ? (loadProgram(day.programId)?.days.find((d) => d.id === day.id)?.exercises ?? []).filter((p) => inLevel(p, session.level as Level)) : [],
    lastOf: (exerciseId) => lastPerformance(exerciseId, id),
    weekKm: kmBetween(addDays(session.date, -7), addDays(session.date, -1)),
  })
}
