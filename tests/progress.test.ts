import { afterEach, describe, expect, test } from 'bun:test'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { bodyMeasurements, bodyWeights, diaryEntries, userProfile, workoutSessions } from '@/server/db/schema'
import { progressSummary } from '@/server/routes/progress'
import { profileSnapshot } from '@/server/profile'
import { addDays } from '@/shared/nutrition'
import { slopePerDay, towardTarget } from '@/shared/stats'

const TODAY = '2026-11-01'

afterEach(() => {
  for (const t of [bodyMeasurements, bodyWeights, diaryEntries, workoutSessions, userProfile]) db.delete(t).run()
})

describe('progress helpers', () => {
  test('slope of a dated series', () => {
    expect(
      slopePerDay([
        { date: '2026-10-01', value: 80 },
        { date: '2026-10-11', value: 79 },
      ]),
    ).toBeCloseTo(-0.1)
    expect(slopePerDay([{ date: '2026-10-01', value: 80 }])).toBeNull()
  })

  test('toward target: share done and weeks left at the current trend', () => {
    expect(towardTarget(90, 85, 80, -0.5)).toEqual({ pct: 0.5, weeksLeft: 10 })
    // Moving away from the target: no estimate.
    expect(towardTarget(90, 85, 80, 0.3).weeksLeft).toBeNull()
    expect(towardTarget(70, 72, 75, 0.25)).toEqual({ pct: 0.4, weeksLeft: 12 })
  })
})

describe('progress summary', () => {
  test('weight path, trend, measurements', async () => {
    db.insert(userProfile).values({ birthDate: '1990-01-01', sex: 'm', heightCm: 180, goal: 'dimagrire', rateKgPerWeek: 0.5, targetWeightKg: 80 }).run()
    // 90 kg 8 weeks ago, then losing 0.5 kg/week.
    for (let i = 56; i >= 1; i--)
      db.insert(bodyWeights)
        .values({ date: addDays(TODAY, -i), weightKg: 90 - ((56 - i) * 0.5) / 7 })
        .run()

    const put = (date: string, body: object) =>
      app.request(`/api/progress/measurements/${date}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    expect((await put('2026-10-01', { waistCm: 92 })).status).toBe(200)
    await put('2026-10-31', { waistCm: 88.5, armCm: 36 })
    expect((await put('2026-10-31', {})).status).toBe(400)

    const p = progressSummary(TODAY)
    expect(p.weight.start).toMatchObject({ kg: 90 })
    expect(p.weight.trendKgPerWeek).toBeCloseTo(-0.5, 1)
    // Planned pace comes from the targets (here slowed by the BMR floor), not straight from the profile.
    expect(p.weight.expectedKgPerWeek).toBeLessThan(0)
    // ~86.6 now: about a third of the way from 90 to 80.
    expect(p.weight.progressPct).toBeGreaterThan(30)
    expect(p.weight.progressPct).toBeLessThan(40)
    expect(p.weight.weeksLeft).toBeGreaterThan(10)
    expect(p.measures.waistCm).toMatchObject({ first: 92, last: 88.5, change: -3.5 })
    expect(p.measures.armCm).toMatchObject({ first: 36, last: 36, change: 0 })
    expect(p.measures.hipsCm).toBeNull()
  })

  test('consistency day by day: the 28 days before today, on/off target and workouts', () => {
    db.insert(userProfile).values({ birthDate: '1990-01-01', sex: 'm', heightCm: 180, goal: 'mantenere' }).run()
    db.insert(bodyWeights)
      .values({ date: addDays(TODAY, -3), weightKg: 80 })
      .run()
    const eat = (date: string, kcal: number) => db.insert(diaryEntries).values({ date, mealSlot: 'pranzo', kind: 'quick', label: 'x', kcal }).run()
    const kcal = profileSnapshot(TODAY).targets!.kcalTarget
    eat(addDays(TODAY, -1), kcal)
    eat(addDays(TODAY, -2), kcal * 2)
    eat(TODAY, kcal)
    db.insert(workoutSessions)
      .values({ date: addDays(TODAY, -2), label: 'A', startedAt: new Date() })
      .run()
    db.insert(workoutSessions)
      .values({ date: addDays(TODAY, -5), label: 'B' })
      .run()

    const days = progressSummary(TODAY).consistency.days
    expect(days).toHaveLength(28)
    expect(days[0]!.date).toBe(addDays(TODAY, -28))
    expect(days.at(-1)).toMatchObject({ date: addDays(TODAY, -1) })
    const day = (n: number) => days.find((d) => d.date === addDays(TODAY, -n))!
    expect(day(1)).toEqual({ date: addDays(TODAY, -1), diary: 'on', workout: false })
    expect(day(2)).toEqual({ date: addDays(TODAY, -2), diary: 'off', workout: true })
    expect(day(3)).toEqual({ date: addDays(TODAY, -3), diary: 'none', workout: false })
    // A session never started does not count.
    expect(day(5).workout).toBe(false)
  })
})
