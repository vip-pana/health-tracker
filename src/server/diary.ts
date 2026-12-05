import { and, eq, isNotNull, sql } from 'drizzle-orm'
import { db } from './db/client'
import { diaryDays, workoutSessions } from './db/schema'
import { defaultTrainingKcal, profileSnapshot } from './profile'
import type { Tx } from './db/client'
import type { DayType } from '../shared/nutrition'
import { uid } from './auth/user'

// Estimated training kcal for a date, from finished sessions. Null when nothing was estimated.
export function trainingKcal(date: string) {
  const row = db
    .select({ kcal: sql<number | null>`sum(${workoutSessions.kcalEst})` })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, uid()), eq(workoutSessions.date, date), isNotNull(workoutSessions.kcalEst)))
    .get()
  return row?.kcal ?? null
}

/**
 * Kcal target of a day (null without a profile). Training days add the finished sessions'
 * estimate, or a typical session of the profile when nothing was logged yet.
 */
export function targetFor(dayType: DayType, date: string) {
  const { targets } = profileSnapshot()
  if (!targets) return null
  if (dayType !== 'allenamento') return targets.kcalTarget
  return Math.round(targets.kcalTarget + (trainingKcal(date) ?? defaultTrainingKcal()))
}

/** The day's targets: kcal from targetFor, carbs follow the training kcal; protein and fat stay. Null without a profile. */
export function dayTargets(dayType: DayType, date: string) {
  const { targets } = profileSnapshot()
  const kcal = targetFor(dayType, date)
  if (!targets || kcal === null) return null
  return { kcal, protein: targets.protein, carbs: Math.round(targets.carbs + (kcal - targets.kcalTarget) / 4), fat: targets.fat }
}

// Create or refresh the day row, snapshotting the day's target for history.
export function touchDay(tx: Tx, date: string, dayType?: DayType) {
  const existing = tx
    .select()
    .from(diaryDays)
    .where(and(eq(diaryDays.userId, uid()), eq(diaryDays.date, date)))
    .get()
  const type = dayType ?? existing?.dayType ?? 'normale'
  const kcalTarget = targetFor(type, date)
  tx.insert(diaryDays)
    .values({ userId: uid(), date, dayType: type, kcalTarget })
    .onConflictDoUpdate({
      target: [diaryDays.userId, diaryDays.date],
      set: { dayType: type, kcalTarget, updatedAt: sql`(unixepoch())` },
    })
    .run()
}
