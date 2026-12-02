import { and, eq, gte, isNotNull, lte, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { bodyWeights, diaryDays, diaryEntries, workoutSessions, workoutSets } from '../db/schema'
import { realExpenditure } from '../insights'
import { profileSnapshot, serverToday } from '../profile'
import { activeProgramId, loadProgram } from '../training'
import { addDays, type MealSlot } from '../../shared/nutrition'
import { uid } from '../auth/user'
import { coachText } from './texts'

const KCAL_PER_KG = 7700
// One review never moves the target by more than this.
const MAX_STEP = 200

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
const r1 = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10)

function weekWindow(end: string) {
  const start = addDays(end, -6)
  const weights = db
    .select({ kg: bodyWeights.weightKg })
    .from(bodyWeights)
    .where(and(eq(bodyWeights.userId, uid()), gte(bodyWeights.date, start), lte(bodyWeights.date, end)))
    .all()
  const days = db
    .select({ date: diaryEntries.date, kcal: sql<number>`sum(${diaryEntries.kcal})`, protein: sql<number>`sum(${diaryEntries.protein})` })
    .from(diaryEntries)
    .where(and(eq(diaryEntries.userId, uid()), gte(diaryEntries.date, start), lte(diaryEntries.date, end)))
    .groupBy(diaryEntries.date)
    .all()
  // Meals logged from a description ("Descrivi"): their values are AI estimates.
  const estimatedMeals =
    db
      .select({ n: sql<number>`count(distinct ${diaryEntries.date} || ${diaryEntries.mealSlot})` })
      .from(diaryEntries)
      .where(and(eq(diaryEntries.userId, uid()), eq(diaryEntries.estimated, true), gte(diaryEntries.date, start), lte(diaryEntries.date, end)))
      .get()?.n ?? 0
  // Deliberately skipped meals ("Salto"), and how the days with a skip went against their target.
  const skipDays = db
    .select({ date: diaryDays.date, skipped: diaryDays.skippedSlots, target: diaryDays.kcalTarget })
    .from(diaryDays)
    .where(and(eq(diaryDays.userId, uid()), gte(diaryDays.date, start), lte(diaryDays.date, end)))
    .all()
    .filter((d) => d.skipped.length)
  const skippedMeals: Record<string, number> = {}
  for (const d of skipDays) for (const s of d.skipped) skippedMeals[s] = (skippedMeals[s] ?? 0) + 1
  const logged = skipDays.flatMap((d) => {
    const day = days.find((x) => x.date === d.date)
    return day && d.target ? [{ kcal: day.kcal, protein: day.protein, target: d.target }] : []
  })
  const sessions = db
    .select({ id: workoutSessions.id, rpe: workoutSessions.rpe })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, uid()), gte(workoutSessions.date, start), lte(workoutSessions.date, end), isNotNull(workoutSessions.startedAt)))
    .all()
  const km =
    db
      .select({ km: sql<number | null>`sum(${workoutSets.distanceKm})` })
      .from(workoutSets)
      .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
      .where(and(eq(workoutSets.userId, uid()), gte(workoutSessions.date, start), lte(workoutSessions.date, end)))
      .get()?.km ?? 0
  return {
    from: start,
    to: end,
    avgWeightKg: r1(avg(weights.map((w) => w.kg))),
    weighIns: weights.length,
    loggedDays: days.length,
    avgKcal: r1(avg(days.map((d) => d.kcal))),
    avgProtein: r1(avg(days.map((d) => d.protein))),
    estimatedMeals,
    skippedMeals,
    daysWithSkip: skipDays.length,
    skipDaysAvgKcal: r1(avg(logged.map((d) => d.kcal))),
    skipDaysAvgTarget: r1(avg(logged.map((d) => d.target))),
    skipDaysAvgProtein: r1(avg(logged.map((d) => d.protein))),
    sessions: sessions.length,
    avgRpe: r1(avg(sessions.flatMap((s) => (s.rpe ? [s.rpe] : [])))),
    km: r1(km),
  }
}

/**
 * The numbers behind a weekly review, computed by the app. The two last complete weeks are
 * compared (yesterday backwards), so today's half-logged day does not skew anything.
 */
export function reviewFacts(today = serverToday()) {
  const { profile, targets } = profileSnapshot()
  const last = weekWindow(addDays(today, -1))
  const prev = weekWindow(addDays(today, -8))
  const programId = activeProgramId()
  const plannedSessions = programId ? (loadProgram(programId)?.days.length ?? 0) : null

  const say = coachText().review
  const notes: string[] = []
  let weeklyChangeKg: number | null = null
  let observedTdee: number | null = null
  let suggestedKcalTarget: number | null = null

  if (last.avgWeightKg !== null && prev.avgWeightKg !== null) weeklyChangeKg = r1(last.avgWeightKg - prev.avgWeightKg)

  // Expected signed weekly change from the goal.
  const expected =
    targets && profile
      ? profile.goal === 'dimagrire' || profile.goal === 'ricomposizione'
        ? -targets.rateKgPerWeek
        : profile.goal === 'massa'
          ? targets.rateKgPerWeek
          : 0
      : null

  // Real maintenance from intake and weight change: only with enough logged data in both weeks.
  const intake = avg([last.avgKcal, prev.avgKcal].filter((x): x is number => x !== null))
  if (weeklyChangeKg !== null && intake !== null && last.loggedDays >= 5 && prev.loggedDays >= 5) {
    observedTdee = Math.round(intake - (weeklyChangeKg * KCAL_PER_KG) / 7)
  }
  // With 3 weeks of complete days and regular weigh-ins, the 4-week estimate the person sees in Andamento wins.
  const real = realExpenditure(today)
  if (real.ready) observedTdee = real.kcal

  if (targets && expected !== null && weeklyChangeKg !== null) {
    const gap = weeklyChangeKg - expected // >0: gaining more / losing less than planned
    const adherent = last.avgKcal !== null && Math.abs(last.avgKcal - targets.kcalTarget) <= targets.kcalTarget * 0.1 && last.loggedDays >= 5
    if (!adherent) {
      notes.push(say.lowAdherence)
    } else if (Math.abs(gap) >= 0.2) {
      // Correct by the energy the gap represents, capped per review, never below BMR.
      const step = Math.max(-MAX_STEP, Math.min(MAX_STEP, Math.round((-gap * KCAL_PER_KG) / 7 / 10) * 10))
      suggestedKcalTarget = Math.max(targets.bmr, targets.kcalTarget + step)
      notes.push(say.offPace(weeklyChangeKg, expected, suggestedKcalTarget - targets.kcalTarget))
    } else {
      notes.push(say.onPace)
    }
  } else {
    notes.push(say.needWeights)
  }
  if (targets && last.avgProtein !== null && last.avgProtein < targets.protein * 0.85) notes.push(say.lowProtein(last.avgProtein, targets.protein))
  if (last.estimatedMeals > 0) notes.push(say.estimated(last.estimatedMeals))
  if (last.daysWithSkip > 0) {
    const which = Object.entries(last.skippedMeals)
      .map(([slot, n]) => `${coachText().slots[slot as MealSlot] ?? slot} ×${n}`)
      .join(', ')
    const short = last.skipDaysAvgKcal !== null && last.skipDaysAvgTarget !== null && last.skipDaysAvgKcal < last.skipDaysAvgTarget * 0.9
    notes.push(short ? say.skippedShort(which, last.skipDaysAvgKcal!, last.skipDaysAvgTarget!) : say.skippedOk(which))
  }
  if (plannedSessions !== null && last.sessions < plannedSessions) notes.push(say.sessions(last.sessions, plannedSessions))
  if (last.avgRpe !== null && last.avgRpe >= 9) notes.push(say.highRpe(last.avgRpe))
  if (prev.km && last.km && last.km > prev.km * 1.1) notes.push(say.running(last.km, prev.km))

  return {
    lastWeek: last,
    previousWeek: prev,
    weeklyChangeKg,
    expectedWeeklyChangeKg: expected,
    observedTdee,
    currentKcalTarget: targets?.kcalTarget ?? null,
    suggestedKcalTarget,
    plannedSessions,
    notes,
  }
}

export type ReviewFacts = ReturnType<typeof reviewFacts>
