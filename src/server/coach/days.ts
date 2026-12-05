import { and, asc, eq, gte, isNotNull, lte } from 'drizzle-orm'
import { db } from '../db/client'
import { diaryDays, diaryEntries, workoutSessions } from '../db/schema'
import { dayTargets } from '../diary'
import { activeProgramId, loadProgram, suggestedDay } from '../training'
import { serverToday } from '../profile'
import { uid } from '../auth/user'
import { MEAL_SLOTS, addDays, weekdayOf, type DayType } from '../../shared/nutrition'

/*
  The days the coach needs to answer day-to-day questions ("what do I eat tonight to close the day?",
  "I overdid it yesterday", "do I train today?"): weekly averages alone cannot answer them.
*/

const r1 = (n: number) => Math.round(n * 10) / 10

function dayRows(from: string, to: string) {
  const days = db
    .select({ date: diaryDays.date, dayType: diaryDays.dayType, skipped: diaryDays.skippedSlots })
    .from(diaryDays)
    .where(and(eq(diaryDays.userId, uid()), gte(diaryDays.date, from), lte(diaryDays.date, to)))
    .all()
  const entries = db
    .select({
      date: diaryEntries.date,
      slot: diaryEntries.mealSlot,
      label: diaryEntries.label,
      kcal: diaryEntries.kcal,
      protein: diaryEntries.protein,
      carbs: diaryEntries.carbs,
      fat: diaryEntries.fat,
      estimated: diaryEntries.estimated,
    })
    .from(diaryEntries)
    .where(and(eq(diaryEntries.userId, uid()), gte(diaryEntries.date, from), lte(diaryEntries.date, to)))
    .orderBy(asc(diaryEntries.createdAt), asc(diaryEntries.id))
    .all()
  const sessions = db
    .select({ date: workoutSessions.date, label: workoutSessions.label, finished: workoutSessions.finishedAt, skipped: workoutSessions.skipped })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, uid()), gte(workoutSessions.date, from), lte(workoutSessions.date, to), isNotNull(workoutSessions.startedAt)))
    .all()
  return { days, entries, sessions }
}

const totals = (items: { kcal: number; protein: number; carbs: number; fat: number }[]) => ({
  kcal: Math.round(items.reduce((s, i) => s + i.kcal, 0)),
  protein: r1(items.reduce((s, i) => s + i.protein, 0)),
  carbs: r1(items.reduce((s, i) => s + i.carbs, 0)),
  fat: r1(items.reduce((s, i) => s + i.fat, 0)),
})

/**
 * Today in full: what was eaten meal by meal, the day's targets and what is left, skipped meals, and the
 * training (the program's day for today, what was done). `now` is the local time, so the coach knows which
 * meals are still ahead.
 */
export function todayFacts(today = serverToday()) {
  const { days, entries, sessions } = dayRows(today, today)
  const day = days[0]
  const dayType: DayType = day?.dayType ?? 'normale'
  const target = dayTargets(dayType, today)
  const eaten = totals(entries)
  const programId = activeProgramId()
  const program = programId ? loadProgram(programId) : null
  const planned = program ? suggestedDay(program, today) : null
  return {
    date: today,
    weekday: weekdayOf(today),
    dayType,
    target,
    eaten,
    left: target && {
      kcal: target.kcal - eaten.kcal,
      protein: r1(target.protein - eaten.protein),
      carbs: r1(target.carbs - eaten.carbs),
      fat: r1(target.fat - eaten.fat),
    },
    meals: Object.fromEntries(
      MEAL_SLOTS.flatMap((slot) => {
        const of = entries.filter((e) => e.slot === slot)
        return of.length ? [[slot, of.map(({ date: _, slot: __, ...e }) => ({ ...e, kcal: Math.round(e.kcal), protein: r1(e.protein) }))]] : []
      }),
    ),
    skippedMeals: day?.skipped ?? [],
    training: {
      plannedDay: planned && { name: planned.name, exercises: planned.exercises.map((e) => e.exercise.name) },
      done: sessions.map((s) => ({ label: s.label, finished: !!s.finished, skipped: !!s.skipped })),
    },
  }
}

/** The days before today, one row each (days with nothing logged and no training are left out). */
export function lastDays(n = 4, today = serverToday()) {
  const from = addDays(today, -n)
  const { days, entries, sessions } = dayRows(from, addDays(today, -1))
  return Array.from({ length: n }, (_, i) => addDays(from, i)).flatMap((date) => {
    const of = entries.filter((e) => e.date === date)
    const trained = sessions.filter((s) => s.date === date && !s.skipped).map((s) => s.label)
    if (!of.length && !trained.length) return []
    const day = days.find((d) => d.date === date)
    const dayType: DayType = day?.dayType ?? 'normale'
    return [
      {
        date,
        weekday: weekdayOf(date),
        ...totals(of),
        kcalTarget: dayTargets(dayType, date)?.kcal ?? null,
        estimatedKcal: Math.round(of.filter((e) => e.estimated).reduce((s, e) => s + e.kcal, 0)),
        skippedMeals: day?.skipped ?? [],
        trained,
      },
    ]
  })
}
