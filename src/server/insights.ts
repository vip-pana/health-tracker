import { and, asc, eq, gte, lte } from 'drizzle-orm'
import { db } from './db/client'
import { bodyWeights, diaryDays, diaryEntries } from './db/schema'
import { activePlan, loadPlan } from './plans'
import { profileSnapshot, serverToday } from './profile'
import { MEAL_SLOTS, addDays, weekdayOf, type MealSlot } from '../shared/nutrition'
import { slopePerDay } from '../shared/stats'
import { uid } from './auth/user'

// The window: the last 4 weeks, today left out (it is still being logged).
const WINDOW = 28
// kcal in a kg of body weight, as everywhere else in the app.
const KCAL_PER_KG = 7700
// Protein counts as reached within 5% of the target.
const PROTEIN_OK = 0.95
// The real expenditure needs 3 weeks of complete days and 2 weigh-ins a week.
const MIN_DAYS = 21
const MIN_WEIGH_INS = 6

/*
  The meals a day must account for to count: the active plan's meals, else the three main ones. A day
  is complete when each of them has something logged or was skipped on purpose; only complete days
  count, so a day with breakfast alone does not pull the averages down.
*/
function window(today: string) {
  const from = addDays(today, -WINDOW)
  const to = addDays(today, -1)
  const plan = activePlan()
  const planSlots = plan
    ? (loadPlan(plan.id)
        ?.slots.filter((s) => s.options.length)
        .map((s) => s.slot) ?? [])
    : []
  const slots: MealSlot[] = planSlots.length ? planSlots : ['colazione', 'pranzo', 'cena']
  const entries = db
    .select({ date: diaryEntries.date, slot: diaryEntries.mealSlot, kcal: diaryEntries.kcal, protein: diaryEntries.protein, option: diaryEntries.mealOptionId })
    .from(diaryEntries)
    .where(and(eq(diaryEntries.userId, uid()), gte(diaryEntries.date, from), lte(diaryEntries.date, to)))
    .all()
  const skipped = new Map(
    db
      .select({ date: diaryDays.date, skipped: diaryDays.skippedSlots })
      .from(diaryDays)
      .where(and(eq(diaryDays.userId, uid()), gte(diaryDays.date, from), lte(diaryDays.date, to)))
      .all()
      .map((d) => [d.date, d.skipped]),
  )
  const dates = Array.from({ length: WINDOW }, (_, i) => addDays(from, i))
  const days = dates.map((date) => {
    const own = entries.filter((e) => e.date === date)
    const skip = skipped.get(date) ?? []
    const complete = slots.every((s) => skip.includes(s) || own.some((e) => e.slot === s))
    return {
      date,
      complete,
      kcal: own.reduce((n, e) => n + e.kcal, 0),
      protein: own.reduce((n, e) => n + e.protein, 0),
      // Each meal: from the plan (every entry is a plan option's), off plan, skipped, or nothing.
      meals: Object.fromEntries(
        MEAL_SLOTS.map((s) => {
          const inSlot = own.filter((e) => e.slot === s)
          const state = skip.includes(s) ? 'skipped' : !inSlot.length ? 'none' : inSlot.every((e) => e.option !== null) ? 'plan' : 'off'
          return [s, state]
        }),
      ) as Record<MealSlot, 'plan' | 'off' | 'skipped' | 'none'>,
    }
  })
  return { from, to, slots, days, hasPlan: planSlots.length > 0 }
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
const round = (n: number | null, step = 1) => (n === null ? null : Math.round(n / step) * step)

/*
  The last 4 weeks of the diary in three answers: how weekends differ from weekdays, which meal leaves
  the plan, and on how many days protein was reached.
*/
export function nutritionInsights(today = serverToday()) {
  const { from, to, slots, days, hasPlan } = window(today)
  const { targets } = profileSnapshot(today)
  const complete = days.filter((d) => d.complete)
  const weekend = complete.filter((d) => weekdayOf(d.date) >= 6)
  const weekdays = complete.filter((d) => weekdayOf(d.date) < 6)
  const proteinTarget = targets?.protein ?? null
  return {
    from,
    to,
    completeDays: complete.length,
    hasPlan,
    kcalTarget: targets?.kcalTarget ?? null,
    weekdays: { days: weekdays.length, kcal: round(mean(weekdays.map((d) => d.kcal))) },
    weekend: { days: weekend.length, kcal: round(mean(weekend.map((d) => d.kcal))) },
    meals: slots.map((slot) => {
      const count = (state: string) => complete.filter((d) => d.meals[slot] === state).length
      return { slot, plan: count('plan'), off: count('off'), skipped: count('skipped') }
    }),
    protein: {
      target: proteinTarget,
      average: round(mean(complete.map((d) => d.protein))),
      reached: proteinTarget === null ? 0 : complete.filter((d) => d.protein >= proteinTarget * PROTEIN_OK).length,
      // Day by day, oldest first: reached, missed, or not counted (incomplete).
      days: days.map((d) => ({
        date: d.date,
        state: !d.complete
          ? ('incomplete' as const)
          : proteinTarget !== null && d.protein >= proteinTarget * PROTEIN_OK
            ? ('reached' as const)
            : ('missed' as const),
      })),
    },
  }
}

/*
  What you really burn, from what you ate and how your weight moved: average intake on complete days
  plus the energy of the weight lost (minus that of the weight gained), over the last 4 weeks. Only
  with 3 weeks of complete days and 2 weigh-ins a week; otherwise how much is missing.
*/
export function realExpenditure(today = serverToday()) {
  const { from, to, days } = window(today)
  const complete = days.filter((d) => d.complete)
  const weights = db
    .select({ date: bodyWeights.date, value: bodyWeights.weightKg })
    .from(bodyWeights)
    .where(and(eq(bodyWeights.userId, uid()), gte(bodyWeights.date, from), lte(bodyWeights.date, to)))
    .orderBy(asc(bodyWeights.date))
    .all()
  const formula = profileSnapshot(today).targets?.tdee ?? null
  const missing = { days: Math.max(0, MIN_DAYS - complete.length), weighIns: Math.max(0, MIN_WEIGH_INS - weights.length) }
  const slope = slopePerDay(weights)
  if (missing.days || missing.weighIns || slope === null) return { ready: false as const, missing, formula: round(formula, 5) }
  const intake = mean(complete.map((d) => d.kcal))!
  return {
    ready: true as const,
    kcal: round(intake - slope * KCAL_PER_KG, 10)!,
    formula: round(formula, 5),
    intake: Math.round(intake),
    weightChangeKg: Math.round(slope * WINDOW * 10) / 10,
  }
}
