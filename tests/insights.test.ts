import { afterEach, describe, expect, test } from 'bun:test'
import { db } from '@/server/db/client'
import { bodyWeights, diaryDays, diaryEntries, userProfile } from '@/server/db/schema'
import { nutritionInsights, realExpenditure } from '@/server/insights'
import { addDays, weekdayOf } from '@/shared/nutrition'

// A Wednesday: the window is the 28 days before it (2026-11-04 … 2026-12-01).
const TODAY = '2026-12-02'

afterEach(() => {
  for (const t of [diaryEntries, diaryDays, bodyWeights, userProfile]) db.delete(t).run()
})

const entry = (date: string, mealSlot: 'colazione' | 'pranzo' | 'cena', kcal: number, protein: number) =>
  db.insert(diaryEntries).values({ date, mealSlot, kind: 'quick', label: 'x', kcal, protein }).run()

// Without an active plan a day counts when breakfast, lunch and dinner are each logged (or skipped).
function fullDay(date: string, kcal: number, protein: number) {
  entry(date, 'colazione', kcal * 0.25, protein * 0.25)
  entry(date, 'pranzo', kcal * 0.4, protein * 0.4)
  entry(date, 'cena', kcal * 0.35, protein * 0.35)
}

const profile = (goal: 'mantenere' | 'dimagrire') => {
  db.insert(userProfile).values({ birthDate: '1990-01-01', sex: 'm', heightCm: 180, goal, rateKgPerWeek: 0.5 }).run()
  db.insert(bodyWeights).values({ date: TODAY, weightKg: 80 }).run()
}

describe('nutrition insights', () => {
  test('averages, meals and protein over complete days only', () => {
    profile('mantenere')
    const breakfastOnly = addDays(TODAY, -3)
    const skippedDinner = addDays(TODAY, -2)
    for (let i = 1; i <= 28; i++) {
      const date = addDays(TODAY, -i)
      if (date === breakfastOnly) entry(date, 'colazione', 300, 20)
      else if (date === skippedDinner) {
        entry(date, 'colazione', 500, 100)
        entry(date, 'pranzo', 1500, 300)
      } else if (weekdayOf(date) >= 6) fullDay(date, 2400, 100)
      else fullDay(date, 2000, 400)
    }
    db.insert(diaryDays)
      .values({ date: skippedDinner, skippedSlots: ['cena'] })
      .run()
    // Today is still being logged: left out.
    entry(TODAY, 'colazione', 300, 20)

    const res = nutritionInsights(TODAY)
    expect([res.from, res.to]).toEqual(['2026-11-04', '2026-12-01'])
    // The breakfast-only day is out; the skipped dinner still makes a complete day.
    expect(res.completeDays).toBe(27)
    // 29 November (breakfast only) is a Sunday; 30 November (skipped dinner, 2000 kcal) a Monday.
    expect(res.weekend).toEqual({ days: 7, kcal: 2400 })
    expect(res.weekdays).toEqual({ days: 20, kcal: 2000 })
    // Quick entries are not from the plan.
    expect(res.meals.find((m) => m.slot === 'cena')).toEqual({ slot: 'cena', plan: 0, off: 26, skipped: 1 })
    expect(res.protein.days).toHaveLength(28)
    expect(res.protein.days.find((d) => d.date === breakfastOnly)!.state).toBe('incomplete')
    // Weekdays at 400 g reach the target; weekends at 100 g do not.
    expect(res.protein.reached).toBe(20)
  })
})

describe('real expenditure', () => {
  test('needs 3 weeks of complete days and 6 weigh-ins, then intake plus the energy of the weight lost', () => {
    profile('dimagrire')
    for (let i = 1; i <= 10; i++) fullDay(addDays(TODAY, -i), 2000, 150)
    db.delete(bodyWeights).run()
    db.insert(bodyWeights)
      .values({ date: addDays(TODAY, -2), weightKg: 80 })
      .run()
    expect(realExpenditure(TODAY)).toMatchObject({ ready: false, missing: { days: 11, weighIns: 5 } })

    for (let i = 11; i <= 28; i++) fullDay(addDays(TODAY, -i), 2000, 150)
    // Two weigh-ins a week, losing 0.2 kg a week: 0.2 × 7700 / 7 = 220 kcal a day below what is burned.
    db.delete(bodyWeights).run()
    for (let i = 28; i >= 1; i -= 3)
      db.insert(bodyWeights)
        .values({ date: addDays(TODAY, -i), weightKg: 80 - (28 - i) * (0.2 / 7) })
        .run()
    const res = realExpenditure(TODAY)
    expect(res.ready).toBe(true)
    if (!res.ready) return
    expect(res.intake).toBe(2000)
    expect(res.kcal).toBe(2220)
    expect(res.weightChangeKg).toBe(-0.8)
    expect(res.formula).toBeGreaterThan(0)
  })
})
