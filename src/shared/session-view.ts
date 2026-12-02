import { alternativesFor, doableWith, nextWeekKmCap, progression, resolveDay, type DoneSet, type ExerciseKind, type Level } from './training'
import { routinesFor } from './routines'

/*
  The session screen's data, worked out from the session, its sets and the catalog. The server builds
  it from the database (server/session-view.ts); the web builds the same thing from what it keeps on
  the phone when a session is changed with no connection (web/lib/offline.ts).
*/

type ExerciseLike = {
  id: number
  name: string
  kind: ExerciseKind
  compound: boolean
  timed: boolean
  pattern: string | null
  equipment: string[]
  media: string | null
  muscles: string[]
}
// Today's target for a program slot, set by the session coach (null clears a planned value).
export type TargetChange = {
  sets?: number | null
  repsMin?: number | null
  repsMax?: number | null
  targetLoadKg?: number | null
  restSec?: number | null
  durationMin?: number | null
  distanceKm?: number | null
  targetPace?: string | null
  hrZone?: number | null
  cardioType?: string | null
}
type SessionLike = {
  id: number
  level: number
  activity: string | null
  programDayId: number | null
  swaps: Record<string, number>
  // Missing in sessions cached on the phone before targets existed.
  targets?: Record<string, TargetChange>
}
type SetLike = { exerciseId: number; plannedExerciseId: number | null; reps: number | null; loadKg: number | null; distanceKm: number | null }
type PlannedLike = {
  exerciseId: number
  warmupSets?: number | null
  sets: number | null
  repsMin: number | null
  repsMax: number | null
  targetLoadKg: number | null
  // Missing in programs cached on the phone before pyramids existed.
  repsBySet?: number[] | null
}
type LastLike = { rpe: number | null; sets: DoneSet[] }

export type SessionViewInput<E, S, W, P, L> = {
  session: S
  sets: W[]
  catalog: E[]
  // Equipment at the session's place (null = everything).
  available: Set<string> | null
  // The program day's exercises in the session's version (level), in order.
  planned: P[]
  // The latest other session with this exercise.
  lastOf: (exerciseId: number) => L | null
  // Km run in the 7 days before the session.
  weekKm: number
}

export function buildSessionView<E extends ExerciseLike, S extends SessionLike, W extends SetLike, P extends PlannedLike, L extends LastLike>({
  session,
  sets,
  catalog,
  available,
  planned,
  lastOf,
  weekKm,
}: SessionViewInput<E, S, W, P, L>) {
  const byId = new Map(catalog.map((e) => [e.id, e]))
  // A planned exercise gone from the catalog cannot be shown.
  const known = planned.filter((p) => byId.has(p.exerciseId))
  const autos = resolveDay(
    known.map((p) => byId.get(p.exerciseId)!),
    catalog,
    available,
  )
  const fromPlan = known.map((plan, i) => {
    const original = byId.get(plan.exerciseId)!
    // Today's target: the program's, with what the coach changed for this session on top.
    const change = session.targets?.[String(plan.exerciseId)]
    // New sets or reps for today replace a pyramid: the day becomes the plain range it says.
    const flat = change && ('sets' in change || 'repsMin' in change || 'repsMax' in change)
    const target = change ? { ...plan, ...change, ...(flat && { repsBySet: null }), exerciseId: plan.exerciseId } : plan
    const chosen = byId.get(session.swaps[String(target.exerciseId)] ?? -1)
    const auto = autos[i]!
    const exercise = chosen ?? auto.exercise
    // What else would do the same job here (the planned one included, if it can be done).
    const alternatives = [original, ...alternativesFor(original, catalog, available)]
      .filter((e) => e.id !== exercise.id && doableWith(e, available))
      // What the swap sheet shows to choose by: the photo, the equipment and the muscles.
      .map((e) => ({ id: e.id, name: e.name, kind: e.kind, equipment: e.equipment, media: e.media, muscles: e.muscles }))
    return {
      target,
      // The program's own target (the phone rebuilds the view from it with no connection).
      planned: plan,
      original: exercise.id === original.id ? null : { id: original.id, name: original.name },
      exercise,
      missing: !chosen && auto.missing,
      alternatives,
    }
  })
  // Which card a set belongs to: its program slot when recorded; older sets (no slot) go to the
  // planned card doing that exercise, else they are off-plan.
  const slotOf = (s: W) =>
    s.plannedExerciseId === 0 ? null : (s.plannedExerciseId ?? fromPlan.find((p) => p.exercise.id === s.exerciseId)?.target.exerciseId ?? null)
  // Anything logged off-plan (added during the session), one card per exercise.
  const extra = [...new Set([...sets.filter((s) => slotOf(s) === null).map((s) => s.exerciseId)])]
    .filter((x) => byId.has(x))
    .map((x) => ({
      target: null,
      planned: null,
      original: null,
      exercise: byId.get(x)!,
      missing: false,
      alternatives: [] as { id: number; name: string; kind: ExerciseKind; equipment: string[]; media: string | null; muscles: string[] }[],
    }))

  const items = [...fromPlan, ...extra].map((item) => {
    const { exercise, target } = item
    const last = lastOf(exercise.id)
    const suggestion =
      exercise.kind === 'cardio'
        ? null
        : progression(
            exercise.kind,
            exercise.compound,
            {
              sets: target?.sets ?? null,
              repsMin: target?.repsMin ?? null,
              repsMax: target?.repsMax ?? null,
              targetLoadKg: target?.targetLoadKg ?? null,
              repsBySet: target?.repsBySet ?? null,
            },
            last?.sets ?? [],
            exercise.timed,
            last?.rpe ?? null,
          )
    return {
      ...item,
      last,
      suggestion,
      sets: sets.filter((s) => (target ? slotOf(s) === target.exerciseId : slotOf(s) === null && s.exerciseId === exercise.id)),
    }
  })

  // Warm-up and cool-down for a program day, from what will actually be done (swaps included).
  const routines =
    session.programDayId != null
      ? routinesFor(
          items.filter((i) => !i.missing).map((i) => i.exercise),
          session.level as Level,
        )
      : null
  // The trainer's own ramp-up sets on the first lift replace the generic tip about them.
  const tip = routines?.warmup.tip
  const ramp = tip?.code === 'ramp' ? items.find((i) => i.exercise.name === tip.exercise)?.target?.warmupSets : null
  if (routines && tip?.code === 'ramp' && ramp) routines.warmup.tip = { code: 'ramp_planned', exercise: tip.exercise, sets: ramp }

  return {
    session,
    items,
    routines,
    cardio: {
      lastWeekKm: Math.round(weekKm * 10) / 10,
      weekCapKm: nextWeekKmCap(weekKm),
    },
  }
}
