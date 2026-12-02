import { addDays, daysIn } from './nutrition'

// How far an active program or meal plan is: it started on `since` and lasts `weeks` weeks.
export type Duration = {
  // 1 in the first week; past `weeks` once it has ended.
  week: number
  weeks: number
  // Its last day (YYYY-MM-DD).
  end: string
  // Days left after today: 0 on the last day, negative once it has ended.
  daysLeft: number
  over: boolean
  // In its last seven days (the app says so on Oggi).
  lastWeek: boolean
}

// Null without a start or a length: nothing to count.
export function durationOf(since: string | null | undefined, weeks: number | null | undefined, today: string): Duration | null {
  if (!since || !weeks) return null
  const end = addDays(since, weeks * 7 - 1)
  const daysLeft = daysIn(today, end) - 1
  return {
    week: Math.floor((daysIn(since, today) - 1) / 7) + 1,
    weeks,
    end,
    daysLeft,
    over: daysLeft < 0,
    lastWeek: daysLeft >= 0 && daysLeft < 7,
  }
}
