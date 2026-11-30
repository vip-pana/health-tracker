import { and, asc, desc, eq, gte, isNotNull, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { bodyWeights, diaryDays, diaryEntries, exercises, workoutSessions, workoutSets, type UserProfile } from '../db/schema'
import { activePlan, loadPlan } from '../plans'
import { profileSnapshot, serverToday } from '../profile'
import { activeProgramId, loadProgram } from '../training'
import { energyWarningIt } from '../../shared/energy'
import { addDays, mondayOf, weekdayOf } from '../../shared/nutrition'
import { doableWith, equipmentAt, levelMinutes, type Place } from '../../shared/training'
import { uid } from '../auth/user'

// Equipment available at each place the user trains in (null = everything, a gym).
export function placesOf(profile: UserProfile | null) {
  const places = (profile?.trainingPlaces.length ? profile.trainingPlaces : ['casa']) as Place[]
  return places.map((place) => ({ place, available: equipmentAt(place, profile?.equipmentByPlace ?? {}) }))
}

// Exercises the user can do in at least one of their places, with their movement pattern
// (same pattern = interchangeable: the app swaps them per place on its own).
export function exercisesForCoach() {
  const places = placesOf(profileSnapshot().profile)
  return db
    .select()
    .from(exercises)
    .where(eq(exercises.userId, uid()))
    .orderBy(asc(exercises.name))
    .all()
    .flatMap((e) => {
      const where = places.filter((p) => doableWith(e, p.available)).map((p) => p.place)
      return where.length
        ? [
            {
              id: e.id,
              name: e.name,
              kind: e.kind,
              pattern: e.pattern,
              compound: e.compound,
              ...(e.timed && { timed: true }),
              ...(e.sided && { sided: true }),
              muscles: e.muscles,
              places: where,
            },
          ]
        : []
    })
}

// Weekly averages of the last `weeks` weeks: weight, intake vs target, sessions.
export function recentHistory(weeks = 6, today = serverToday()) {
  const from = addDays(mondayOf(today), -7 * (weeks - 1))
  const weights = db
    .select({ date: bodyWeights.date, kg: bodyWeights.weightKg })
    .from(bodyWeights)
    .where(and(eq(bodyWeights.userId, uid()), gte(bodyWeights.date, from)))
    .all()
  const intake = db
    .select({ date: diaryEntries.date, kcal: sql<number>`sum(${diaryEntries.kcal})`, protein: sql<number>`sum(${diaryEntries.protein})` })
    .from(diaryEntries)
    .where(and(eq(diaryEntries.userId, uid()), gte(diaryEntries.date, from), sql`${diaryEntries.date} < ${today}`))
    .groupBy(diaryEntries.date)
    .all()
  const targets = new Map(
    db
      .select()
      .from(diaryDays)
      .where(and(eq(diaryDays.userId, uid()), gte(diaryDays.date, from)))
      .all()
      .map((d) => [d.date, d.kcalTarget]),
  )
  const estimated = db
    .select({ date: diaryEntries.date, slot: diaryEntries.mealSlot })
    .from(diaryEntries)
    .where(and(eq(diaryEntries.userId, uid()), eq(diaryEntries.estimated, true), gte(diaryEntries.date, from)))
    .groupBy(diaryEntries.date, diaryEntries.mealSlot)
    .all()
  const skips = db
    .select({ date: diaryDays.date, skipped: diaryDays.skippedSlots })
    .from(diaryDays)
    .where(and(eq(diaryDays.userId, uid()), gte(diaryDays.date, from)))
    .all()
    .filter((d) => d.skipped.length)
  const sessions = db
    .select({ date: workoutSessions.date, label: workoutSessions.label, rpe: workoutSessions.rpe, minutes: workoutSessions.durationMin })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, uid()), gte(workoutSessions.date, from), isNotNull(workoutSessions.startedAt)))
    .all()

  const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null)
  return Array.from({ length: weeks }, (_, i) => {
    const start = addDays(from, 7 * i)
    const end = addDays(start, 6)
    const inWeek = <T extends { date: string }>(xs: T[]) => xs.filter((x) => x.date >= start && x.date <= end)
    const days = inWeek(intake)
    return {
      week: start,
      avgWeightKg: avg(inWeek(weights).map((w) => w.kg)),
      loggedDays: days.length,
      avgKcal: avg(days.map((d) => d.kcal)),
      avgTarget: avg(days.flatMap((d) => (targets.get(d.date) ? [targets.get(d.date)!] : []))),
      avgProtein: avg(days.map((d) => d.protein)),
      estimatedMeals: inWeek(estimated).length,
      skippedMeals: inWeek(skips).reduce((n, d) => n + d.skipped.length, 0),
      sessions: inWeek(sessions).length,
      avgRpe: avg(inWeek(sessions).flatMap((s) => (s.rpe ? [s.rpe] : []))),
    }
  })
}

/**
 * The last `weeks` weeks of training day by day (program days done and activities logged outside the
 * app, like a run), with the weekday: what the coach needs to say on which day a workout fits best.
 */
export function recentSessions(weeks = 4, today = serverToday()) {
  return db
    .select({
      date: workoutSessions.date,
      label: workoutSessions.label,
      activity: workoutSessions.activity,
      minutes: workoutSessions.durationMin,
      rpe: workoutSessions.rpe,
    })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, uid()), gte(workoutSessions.date, addDays(today, -7 * weeks)), isNotNull(workoutSessions.startedAt)))
    .orderBy(asc(workoutSessions.date))
    .all()
    .map((x) => ({ ...x, weekday: weekdayOf(x.date) }))
}

// Last performance per exercise in the active program, so a new program can start from real loads.
export function recentLifts(limit = 30) {
  return db
    .select({
      exercise: exercises.name,
      date: workoutSessions.date,
      reps: workoutSets.reps,
      loadKg: workoutSets.loadKg,
      km: workoutSets.distanceKm,
      min: workoutSets.durationMin,
    })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
    .where(eq(workoutSets.userId, uid()))
    .orderBy(desc(workoutSessions.date), desc(workoutSets.id))
    .limit(limit)
    .all()
}

// What the user wrote at the end of recent workouts (an exercise skipped and why, a pain, a swap
// they would like): the coach should act on it when making the next program.
export function recentSessionNotes(limit = 10) {
  return db
    .select({ date: workoutSessions.date, session: workoutSessions.label, notes: workoutSessions.notes })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, uid()), sql`${workoutSessions.notes} is not null and ${workoutSessions.notes} != ''`))
    .orderBy(desc(workoutSessions.date), desc(workoutSessions.id))
    .limit(limit)
    .all()
}

// The user, as the coach sees it. Only built when the user asks the coach for something.
export function userContext() {
  const { profile, weight, targets } = profileSnapshot()
  const plan = activePlan()
  const programId = activeProgramId()
  return {
    today: serverToday(),
    profile: profile && {
      sex: profile.sex,
      birthDate: profile.birthDate,
      heightCm: profile.heightCm,
      activityLevel: profile.activityLevel,
      goal: profile.goal,
      rateKgPerWeek: profile.rateKgPerWeek,
      targetWeightKg: profile.targetWeightKg,
      excludedFoods: profile.excludedFoods,
      foodPreferences: profile.foodPreferences,
      nutritionNotes: profile.nutritionNotes,
      experience: profile.experience,
      trainingDaysPerWeek: profile.trainingDaysPerWeek,
      sessionMinutes: profile.sessionMinutes,
      trainingPlaces: profile.trainingPlaces,
      equipmentByPlace: profile.equipmentByPlace,
      // Time budget of the three versions of every training day.
      levelMinutes: levelMinutes(profile.sessionMinutes),
      injuries: profile.injuries,
      trainingNotes: profile.trainingNotes,
    },
    weight,
    // Computed by the app (Mifflin-St Jeor + safety limits). Constraints, not suggestions.
    targets: targets && { ...targets, warnings: targets.warnings.map(energyWarningIt) },
    activePlan: plan ? loadPlan(plan.id) : null,
    activeProgram: programId ? loadProgram(programId) : null,
    history: recentHistory(),
    recentLifts: recentLifts(),
    sessionNotes: recentSessionNotes(),
  }
}
