// Pure helpers shared by server and web: no DB or DOM imports here.

export const MEAL_SLOTS = ['colazione', 'spuntino', 'pranzo', 'merenda', 'cena'] as const
export type MealSlot = (typeof MEAL_SLOTS)[number]

export const SLOT_LABELS: Record<MealSlot, string> = {
  colazione: 'Colazione',
  spuntino: 'Spuntino',
  pranzo: 'Pranzo',
  merenda: 'Merenda',
  cena: 'Cena',
}

export type Macros = { kcal: number; protein: number; carbs: number; fat: number }

export const ZERO: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 }

const round1 = (n: number) => Math.round(n * 10) / 10

// Product values are per 100 base_unit.
export const macrosFor = (per100: Macros, quantity: number): Macros => ({
  kcal: round1((per100.kcal * quantity) / 100),
  protein: round1((per100.protein * quantity) / 100),
  carbs: round1((per100.carbs * quantity) / 100),
  fat: round1((per100.fat * quantity) / 100),
})

export const sumMacros = (list: Macros[]): Macros =>
  list.reduce(
    (a, m) => ({
      kcal: round1(a.kcal + m.kcal),
      protein: round1(a.protein + m.protein),
      carbs: round1(a.carbs + m.carbs),
      fat: round1(a.fat + m.fat),
    }),
    ZERO,
  )

// ISO weekday of a YYYY-MM-DD date: 1 = Monday … 7 = Sunday.
export function weekdayOf(date: string) {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay()
  return d === 0 ? 7 : d
}

// Calendar arithmetic on YYYY-MM-DD strings, timezone-free.
export function addDays(date: string, n: number) {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export const mondayOf = (date: string) => addDays(date, 1 - weekdayOf(date))

// Days from `from` to `to`, both included: 7 for a Monday–Sunday week.
export const daysIn = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1

// Months on YYYY-MM-DD strings: the 1st of the month of `date`, `n` months later, and its last day.
export const monthOf = (date: string) => `${date.slice(0, 7)}-01`
export function addMonths(date: string, n: number) {
  const d = new Date(`${monthOf(date)}T12:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() + n)
  return d.toISOString().slice(0, 10)
}
export const monthEnd = (date: string) => addDays(addMonths(date, 1), -1)

export type DayType = 'normale' | 'allenamento'

type SlotOptions = { slot: MealSlot; options: { id: number; kcal: number }[] }

// Daily range a plan allows: cheapest and richest option of every slot (empty slots count 0).
export function dailyRange(slots: SlotOptions[]) {
  let min = 0
  let max = 0
  for (const { options } of slots) {
    if (!options.length) continue
    const kcal = options.map((o) => o.kcal)
    min += Math.min(...kcal)
    max += Math.max(...kcal)
  }
  return { min, max }
}

export type OptionFit = { id: number; kcal: number; budget: number; exceeds: boolean }

/**
 * Re-planning after what has been eaten: for each slot still open, rank its options by how
 * close they get to that slot's share of the remaining kcal.
 * - share: remaining kcal split across open slots in proportion to their average option size;
 * - exceeds: even with the lightest choice in every other open slot, this option breaks the target.
 */
export function rankOptions(remaining: number, openSlots: SlotOptions[]): Map<MealSlot, OptionFit[]> {
  const avg = (o: { kcal: number }[]) => (o.length ? o.reduce((s, x) => s + x.kcal, 0) / o.length : 0)
  const minOf = (o: { kcal: number }[]) => (o.length ? Math.min(...o.map((x) => x.kcal)) : 0)
  const totalAvg = openSlots.reduce((s, x) => s + avg(x.options), 0)
  const totalMin = openSlots.reduce((s, x) => s + minOf(x.options), 0)

  const out = new Map<MealSlot, OptionFit[]>()
  for (const { slot, options } of openSlots) {
    const budget = totalAvg > 0 ? (remaining * avg(options)) / totalAvg : 0
    const othersMin = totalMin - minOf(options)
    out.set(
      slot,
      options
        .map((o) => ({ id: o.id, kcal: o.kcal, budget: Math.round(budget), exceeds: o.kcal + othersMin > remaining }))
        .sort((a, b) => Math.abs(a.kcal - budget) - Math.abs(b.kcal - budget)),
    )
  }
  return out
}

// Skipped meals: how much bigger the meals still to eat should be so the day still reaches its
// target. 1 when nothing is skipped or nothing is missing; capped at +40% (a bigger lunch than that
// is not a meal anyone eats, and the rest is better accepted as a slightly short day).
export const MAX_CATCH_UP = 1.4
export function catchUpFactor(remainingKcal: number, plannedKcal: number, anySkipped: boolean) {
  if (!anySkipped || plannedKcal <= 0 || remainingKcal <= plannedKcal) return 1
  return Math.min(MAX_CATCH_UP, Math.round((remainingKcal / plannedKcal) * 20) / 20)
}

// Default split of the day's kcal across meals; slots not used share their part proportionally.
export const SLOT_SHARES: Record<MealSlot, number> = { colazione: 0.2, spuntino: 0.1, pranzo: 0.3, merenda: 0.1, cena: 0.3 }

export function slotBudgets(kcal: number, used: MealSlot[]) {
  const total = used.reduce((s, x) => s + SLOT_SHARES[x], 0)
  return Object.fromEntries(used.map((s) => [s, Math.round((kcal * SLOT_SHARES[s]) / total)])) as Partial<Record<MealSlot, number>>
}
