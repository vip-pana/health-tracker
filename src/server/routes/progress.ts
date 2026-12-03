import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { and, asc, eq, gte, isNotNull, lte, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { bodyMeasurements, bodyWeights, diaryDays, diaryEntries, exercises, workoutSessions, workoutSets } from '../db/schema'
import { currentWeight, profileSnapshot, serverToday } from '../profile'
import { activeProgramId, loadProgram } from '../training'
import { realExpenditure } from '../insights'
import { addDays } from '../../shared/nutrition'
import { onTarget, slopePerDay, towardTarget } from '../../shared/stats'
import { oneRepMax } from '../../shared/training'
import { uid } from '../auth/user'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const cm = z.number().min(10).max(300).nullish()

const MEASURES = ['waistCm', 'hipsCm', 'chestCm', 'armCm', 'thighCm', 'bodyFatPct'] as const
type Measure = (typeof MEASURES)[number]

const r1 = (n: number | null | undefined) => (n == null ? null : Math.round(n * 10) / 10)

// The big picture: where you started, where you are, where you are heading, and how consistent you were.
export function progressSummary(today = serverToday()) {
  const { profile, targets } = profileSnapshot(today)
  const weights = db
    .select({ date: bodyWeights.date, value: bodyWeights.weightKg })
    .from(bodyWeights)
    .where(eq(bodyWeights.userId, uid()))
    .orderBy(asc(bodyWeights.date))
    .all()
  const now = currentWeight()

  // Trend over the last 4 weeks, as kg/week (needs at least a week of span).
  const recent = weights.filter((w) => w.date >= addDays(today, -28))
  const spanDays = recent.length ? (Date.parse(recent.at(-1)!.date) - Date.parse(recent[0]!.date)) / 86_400_000 : 0
  const slope = spanDays >= 7 ? slopePerDay(recent) : null
  const trendKgPerWeek = slope === null ? null : Math.round(slope * 7 * 100) / 100

  const expectedKgPerWeek =
    profile && targets
      ? profile.goal === 'dimagrire' || profile.goal === 'ricomposizione'
        ? -targets.rateKgPerWeek
        : profile.goal === 'massa'
          ? targets.rateKgPerWeek
          : 0
      : null

  const start = weights[0] ?? null
  const target = profile?.targetWeightKg ?? null
  const toward = start && now && target !== null ? towardTarget(start.value, now.weightKg, target, trendKgPerWeek) : null

  // Measurements: first and latest value of each, so the change is visible at a glance.
  const rows = db.select().from(bodyMeasurements).where(eq(bodyMeasurements.userId, uid())).orderBy(asc(bodyMeasurements.date)).all()
  const measures = Object.fromEntries(
    MEASURES.map((m) => {
      const withValue = rows.filter((r) => r[m] != null)
      const first = withValue[0]
      const last = withValue.at(-1)
      return [m, first && last ? { first: first[m], firstDate: first.date, last: last[m], lastDate: last.date, change: r1(last[m]! - first[m]!) } : null]
    }),
  ) as Record<Measure, { first: number | null; firstDate: string; last: number | null; lastDate: string; change: number | null } | null>

  // Consistency over the last 4 closed weeks.
  const from = addDays(today, -28)
  const days = db
    .select({ date: diaryEntries.date, kcal: sql<number>`sum(${diaryEntries.kcal})` })
    .from(diaryEntries)
    .where(and(eq(diaryEntries.userId, uid()), gte(diaryEntries.date, from), sql`${diaryEntries.date} < ${today}`))
    .groupBy(diaryEntries.date)
    .all()
  const dayTargets = new Map(
    db
      .select()
      .from(diaryDays)
      .where(and(eq(diaryDays.userId, uid()), gte(diaryDays.date, from)))
      .all()
      .map((d) => [d.date, d.kcalTarget]),
  )
  const onTargetDays = days.filter((d) => {
    const t = dayTargets.get(d.date) ?? targets?.kcalTarget
    return t ? onTarget(d.kcal, t) : false
  }).length
  const sessionDates = db
    .select({ date: workoutSessions.date })
    .from(workoutSessions)
    .where(
      and(eq(workoutSessions.userId, uid()), gte(workoutSessions.date, from), sql`${workoutSessions.date} < ${today}`, isNotNull(workoutSessions.startedAt)),
    )
    .all()
    .map((s) => s.date)
  const sessions = sessionDates.length
  // The same 4 weeks day by day, oldest first (the Costanza grid): on/off target, nothing logged, and whether you trained.
  const kcalByDay = new Map(days.map((d) => [d.date, d.kcal]))
  const trained = new Set(sessionDates)
  const dayByDay = Array.from({ length: 28 }, (_, i) => {
    const date = addDays(from, i)
    const kcal = kcalByDay.get(date)
    const t = dayTargets.get(date) ?? targets?.kcalTarget
    const diary: 'on' | 'off' | 'none' = kcal === undefined ? 'none' : t && onTarget(kcal, t) ? 'on' : 'off'
    return { date, diary, workout: trained.has(date) }
  })
  const programId = activeProgramId()
  const plannedPerWeek = programId ? (loadProgram(programId)?.days.length ?? 0) : (profile?.trainingDaysPerWeek ?? 0)

  // Strength: best estimated 1RM in the last 4 weeks vs the 8 weeks before, per lift.
  const lifts = db
    .select({ id: exercises.id, name: exercises.name, date: workoutSessions.date, reps: workoutSets.reps, loadKg: workoutSets.loadKg })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
    .where(
      and(
        eq(workoutSets.userId, uid()),
        eq(exercises.kind, 'pesi'),
        gte(workoutSessions.date, addDays(today, -84)),
        lte(workoutSessions.date, today),
        sql`${workoutSets.loadKg} > 0`,
        sql`${workoutSets.reps} > 0`,
      ),
    )
    .all()
  const byLift = new Map<number, { name: string; now: number; before: number }>()
  for (const l of lifts) {
    const e = oneRepMax(l.loadKg!, l.reps!)
    const cur = byLift.get(l.id) ?? { name: l.name, now: 0, before: 0 }
    if (l.date >= from) cur.now = Math.max(cur.now, e)
    else cur.before = Math.max(cur.before, e)
    byLift.set(l.id, cur)
  }
  const strength = [...byLift.entries()]
    .filter(([, v]) => v.now > 0)
    .map(([id, v]) => ({ exerciseId: id, name: v.name, e1rm: v.now, change: v.before ? r1(v.now - v.before) : null }))
    .sort((a, b) => b.e1rm - a.e1rm)
    .slice(0, 5)

  return {
    goal: profile?.goal ?? null,
    weight: {
      start: start && { kg: start.value, date: start.date },
      current: now,
      target,
      trendKgPerWeek,
      expectedKgPerWeek,
      progressPct: toward ? Math.round(toward.pct * 100) : null,
      weeksLeft: toward?.weeksLeft ?? null,
    },
    measures,
    consistency: { loggedDays: days.length, onTargetDays, sessions, plannedSessions: plannedPerWeek * 4, days: dayByDay },
    strength,
    expenditure: realExpenditure(today),
  }
}

export const progressRoutes = new Hono()
  .get('/', (c) => c.json(progressSummary()))
  .get('/measurements', (c) => c.json(db.select().from(bodyMeasurements).where(eq(bodyMeasurements.userId, uid())).orderBy(asc(bodyMeasurements.date)).all()))
  // One set of measurements per day: a second save that day overwrites it.
  .put(
    '/measurements/:date',
    zValidator('param', z.object({ date: isoDate })),
    zValidator(
      'json',
      z.object({
        waistCm: cm,
        hipsCm: cm,
        chestCm: cm,
        armCm: cm,
        thighCm: cm,
        bodyFatPct: z.number().min(2).max(70).nullish(),
        note: z.string().trim().max(500).nullish(),
      }),
    ),
    (c) => {
      const { date } = c.req.valid('param')
      const input = c.req.valid('json')
      const values = Object.fromEntries(Object.entries(input).map(([k, v]) => [k, v ?? null]))
      if (MEASURES.every((m) => values[m] == null)) return c.json({ error: 'empty_measurements' }, 400)
      const row = db
        .insert(bodyMeasurements)
        .values({ ...values, userId: uid(), date })
        .onConflictDoUpdate({ target: [bodyMeasurements.userId, bodyMeasurements.date], set: { ...values, updatedAt: sql`(unixepoch())` } })
        .returning()
        .get()
      return c.json(row, 200)
    },
  )
  .delete('/measurements/:date', zValidator('param', z.object({ date: isoDate })), (c) => {
    db.delete(bodyMeasurements)
      .where(and(eq(bodyMeasurements.userId, uid()), eq(bodyMeasurements.date, c.req.valid('param').date)))
      .run()
    return c.json({ ok: true }, 200)
  })
