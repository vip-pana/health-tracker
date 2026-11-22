// Training rules computed by code (progression, estimates). The AI coach proposes programs;
// it does not decide the next load.

export type ExerciseKind = 'pesi' | 'corpo_libero' | 'cardio'

export type Target = {
  sets: number | null
  repsMin: number | null
  repsMax: number | null
  targetLoadKg: number | null
}

export type DoneSet = { reps: number | null; loadKg: number | null }

// Why the suggestion, as a code with its numbers: the web writes it in the user's language.
export type ProgressionNote =
  | { code: 'first_bodyweight' }
  | { code: 'first_load' }
  | { code: 'first_hold'; sec: number }
  | { code: 'bw_hard'; reps: number | null; rpe: number | null }
  | { code: 'bw_harder'; reps: number | null; easy: boolean }
  | { code: 'bw_target'; reps: number | null }
  | { code: 'no_load' }
  | { code: 'load_hard'; reps: number | null; rpe: number | null; load: number }
  | { code: 'load_up'; reps: number | null; step: number; easy: boolean; load: number }
  | { code: 'load_same'; reps: number | null; load: number; next: number }
  | { code: 'hold_hard'; sec: number; rpe: number | null }
  | { code: 'hold_up'; sec: number; next: number }
  | { code: 'hold_target'; sec: number }

export type Suggestion = { loadKg: number | null; reps: number | null; note: ProgressionNote }

const roundTo = (n: number, step: number) => Math.round(n / step) * step

// Session effort (RPE 1–10) of the last time: 9–10 = it was at the limit, ≤5 = it was easy.
export const HARD_RPE = 9
export const EASY_RPE = 5
const effortOf = (rpe: number | null | undefined) => (rpe == null ? 'ok' : rpe >= HARD_RPE ? 'hard' : rpe <= EASY_RPE ? 'easy' : 'ok')

/**
 * Double progression for weights: when every target set reached the top of the rep range,
 * add load (+2.5 kg, or +5% rounded to 2.5 kg on compound lifts); otherwise keep the load and
 * chase reps. Bodyweight: reps up to the top of the range, never above it (the plan's range is
 * what the day says); once every set is there, the note says to move to a harder variant. The
 * last session's effort tunes the step: at the limit (RPE ≥ 9) hold and consolidate; easy
 * (RPE ≤ 5) take a double step.
 */
export function progression(kind: ExerciseKind, compound: boolean, target: Target, last: DoneSet[], timed = false, lastRpe: number | null = null): Suggestion {
  if (timed) return holdProgression(target, last, lastRpe)
  const effort = effortOf(lastRpe)
  const top = target.repsMax ?? target.repsMin
  if (!last.length) {
    if (kind === 'corpo_libero') return { loadKg: null, reps: top, note: { code: 'first_bodyweight' } }
    return { loadKg: target.targetLoadKg, reps: top, note: { code: 'first_load' } }
  }
  const sets = target.sets ?? last.length
  const lastLoad = Math.max(...last.map((s) => s.loadKg ?? 0))
  const allTop = top !== null && last.length >= sets && last.every((s) => (s.reps ?? 0) >= top)

  // Weights logged without kg: nothing to progress from, ask for them.
  if (kind === 'pesi' && lastLoad === 0) return { loadKg: target.targetLoadKg, reps: top, note: { code: 'no_load' } }
  if (kind === 'corpo_libero' || lastLoad === 0) {
    if (allTop && effort === 'hard') return { loadKg: null, reps: top, note: { code: 'bw_hard', reps: top, rpe: lastRpe } }
    if (allTop) return { loadKg: null, reps: top, note: { code: 'bw_harder', reps: top, easy: effort === 'easy' } }
    return { loadKg: null, reps: top, note: { code: 'bw_target', reps: top } }
  }
  const base = compound ? Math.max(2.5, roundTo(lastLoad * 0.05, 2.5)) : 2.5
  if (allTop && effort === 'hard') return { loadKg: lastLoad, reps: top, note: { code: 'load_hard', reps: top, rpe: lastRpe, load: lastLoad } }
  if (allTop) {
    const step = effort === 'easy' ? base * 2 : base
    return {
      loadKg: lastLoad + step,
      reps: target.repsMin ?? top,
      note: { code: 'load_up', reps: top, step, easy: effort === 'easy', load: lastLoad + step },
    }
  }
  // Same load as the floor; the note says what unlocks the next step.
  return { loadKg: lastLoad, reps: top, note: { code: 'load_same', reps: top, load: lastLoad, next: lastLoad + base } }
}

// Held positions: `reps` are seconds. All sets at the top of the range → +5 s next time.
export const DEFAULT_HOLD_SEC = 30

function holdProgression(target: Target, last: DoneSet[], lastRpe: number | null): Suggestion {
  const top = target.repsMax ?? target.repsMin ?? DEFAULT_HOLD_SEC
  if (!last.length) return { loadKg: null, reps: top, note: { code: 'first_hold', sec: top } }
  const sets = target.sets ?? last.length
  const effort = effortOf(lastRpe)
  if (last.length >= sets && last.every((s) => (s.reps ?? 0) >= top)) {
    if (effort === 'hard') return { loadKg: null, reps: top, note: { code: 'hold_hard', sec: top, rpe: lastRpe } }
    const more = effort === 'easy' ? 10 : 5
    return { loadKg: null, reps: top + more, note: { code: 'hold_up', sec: top, next: top + more } }
  }
  return { loadKg: null, reps: top, note: { code: 'hold_target', sec: top } }
}

// Cardio: weekly volume grows at most 10%.
export const nextWeekKmCap = (lastWeekKm: number) => Math.round(lastWeekKm * 1.1 * 10) / 10

// Epley estimate of the one-rep max.
export const oneRepMax = (loadKg: number, reps: number) => (reps <= 1 ? loadKg : Math.round(loadKg * (1 + reps / 30) * 10) / 10)

// METs for the kcal estimate; net of resting (MET - 1) so it can be added to the daily need.
const MET: Record<ExerciseKind, number> = { pesi: 5, corpo_libero: 4, cardio: 8 }

/**
 * Estimated kcal burned above resting. Running uses speed when known (MET ≈ 1.6 × km/h,
 * clamped to 6–14); everything else a flat MET for the session's dominant kind.
 */
export function sessionKcal(kind: ExerciseKind, minutes: number, weightKg: number, runKm?: number | null, rpe?: number | null, baseMet?: number) {
  let met = baseMet ?? MET[kind]
  const fromSpeed = kind === 'cardio' && !!runKm && minutes > 0
  if (fromSpeed) met = Math.min(14, Math.max(6, (runKm / (minutes / 60)) * 1.6))
  // Effort scales the flat METs (RPE 5 = as is, 1 ≈ −25%, 10 ≈ +30%); a run's speed already says how hard it was.
  else if (rpe) met *= 0.7 + 0.06 * Math.min(10, Math.max(1, rpe))
  return Math.round((met - 1) * weightKg * (minutes / 60))
}

/**
 * Too much fatigue lately? Given the effort of the latest rated sessions (newest first):
 * the last two at 9–10, or the last three all at 8+, means it's time to ease off.
 */
export function fatigueAlert(rpes: number[]): { rpes: number[] } | null {
  const [a, b, c] = rpes
  if (a != null && b != null && a >= HARD_RPE && b >= HARD_RPE) return { rpes: [a, b] }
  if (a != null && b != null && c != null && a >= 8 && b >= 8 && c >= 8) return { rpes: [a, b, c] }
  return null
}

// "5:45/km" from km and minutes.
export function pace(km: number, minutes: number) {
  if (!km) return null
  const perKm = minutes / km
  const m = Math.floor(perKm)
  const s = Math.round((perKm - m) * 60)
  return `${s === 60 ? m + 1 : m}:${String(s === 60 ? 0 : s).padStart(2, '0')}/km`
}

// --- Free sessions: instead of an empty session, pick what you're doing.
// `exercise` = catalog exercise logged in the session (cardio: minutes, km, HR); without one the
// session is just timed (sport…). `met` estimates kcal when there's nothing more precise.
export const ACTIVITIES = [
  { id: 'corsa', label: 'Corsa', icon: '🏃', met: 9.8, exercise: 'Corsa — fondo lento' },
  { id: 'camminata', label: 'Camminata', icon: '🚶', met: 4.3, exercise: 'Camminata veloce' },
  { id: 'bici', label: 'Bici', icon: '🚴', met: 7.5, exercise: 'Cyclette' },
  { id: 'corda', label: 'Corda', icon: '🪢', met: 11, exercise: 'Salto della corda', retired: true },
  { id: 'nuoto', label: 'Nuoto', icon: '🏊', met: 7, retired: true },
  { id: 'hiit', label: 'HIIT / circuito', icon: '🔥', met: 8, retired: true },
  { id: 'padel', label: 'Padel / tennis', icon: '🎾', met: 7 },
  { id: 'calcio', label: 'Calcetto / calcio', icon: '⚽', met: 7 },
  { id: 'basket', label: 'Basket / volley', icon: '🏀', met: 6 },
  { id: 'arrampicata', label: 'Arrampicata', icon: '🧗', met: 8 },
  { id: 'yoga', label: 'Yoga / mobilità', icon: '🧘', met: 2.8, retired: true },
  { id: 'pesi', label: 'Pesi a scelta', icon: '🏋️', met: 5, retired: true },
] as const satisfies readonly { id: string; label: string; icon: string; met: number; exercise?: string; retired?: true }[]
export type ActivityId = (typeof ACTIVITIES)[number]['id']
// What the picker offers. Retired ones (never used) stay above so old sessions keep their name and kcal.
export const PICKABLE_ACTIVITIES = ACTIVITIES.filter((a) => !('retired' in a))
export const ACTIVITY_IDS = ACTIVITIES.map((a) => a.id) as [ActivityId, ...ActivityId[]]
export const activityOf = (id: string | null | undefined) => ACTIVITIES.find((a) => a.id === id) ?? null

// --- Session lengths: every program day comes in three versions.
export type Level = 1 | 2 | 3
export const LEVELS: { value: Level; label: string }[] = [
  { value: 1, label: 'Corto' },
  { value: 2, label: 'Medio' },
  { value: 3, label: 'Lungo' },
]
export const LEVEL_LABELS: Record<Level, string> = { 1: 'Corto', 2: 'Medio', 3: 'Lungo' }

const round5 = (n: number) => Math.round(n / 5) * 5
// Time budget of each version from the minutes the user has on a normal day (= medio).
export const levelMinutes = (sessionMinutes: number): Record<Level, number> => ({
  1: Math.max(20, round5(sessionMinutes * 0.6)),
  2: sessionMinutes,
  3: round5(sessionMinutes * 1.5),
})

export const inLevel = (row: { minLevel: number; maxLevel: number }, level: Level) => row.minLevel <= level && level <= row.maxLevel

// --- Places and equipment
export type Place = 'palestra' | 'casa' | 'aperto'

// Equipment available at a place; null = everything (a gym).
export function equipmentAt(place: Place, byPlace: Partial<Record<'casa' | 'aperto', string[]>>) {
  return place === 'palestra' ? null : new Set(byPlace[place] ?? [])
}

type Ex = { id: number; name: string; kind: string; compound: boolean; pattern: string | null; equipment: string[] }

export const doableWith = (e: { equipment: string[] }, available: Set<string> | null) => !available || e.equipment.every((x) => available.has(x))

/**
 * Same-movement exercises that can be done with what is available: same kind first, then the
 * same compound/isolation nature, then by name. This is what "alternativa" means in the app.
 */
export function alternativesFor<E extends Ex>(exercise: E, catalog: E[], available: Set<string> | null) {
  if (!exercise.pattern) return []
  return catalog
    .filter((c) => c.id !== exercise.id && c.pattern === exercise.pattern && doableWith(c, available))
    .sort(
      (a, b) =>
        Number(b.kind === exercise.kind) - Number(a.kind === exercise.kind) ||
        Number(b.compound === exercise.compound) - Number(a.compound === exercise.compound) ||
        a.name.localeCompare(b.name),
    )
}

// The exercise to actually do here: the planned one if possible, else its best alternative
// (skipping ids in `taken`, unless nothing else is left).
export function resolveExercise<E extends Ex>(exercise: E, catalog: E[], available: Set<string> | null, taken: Set<number> = new Set()) {
  if (doableWith(exercise, available)) return { exercise, substituted: false, missing: false }
  const alts = alternativesFor(exercise, catalog, available)
  const alt = alts.find((a) => !taken.has(a.id)) ?? alts[0]
  return alt ? { exercise: alt, substituted: true, missing: false } : { exercise, substituted: false, missing: true }
}

/**
 * A whole day at one place: like resolveExercise for each planned exercise, but a substitute is
 * not repeated within the day when another one exists (no "Mountain climber" three times).
 */
export function resolveDay<E extends Ex>(planned: E[], catalog: E[], available: Set<string> | null) {
  const taken = new Set(planned.filter((e) => doableWith(e, available)).map((e) => e.id))
  return planned.map((e) => {
    const r = resolveExercise(e, catalog, available, taken)
    taken.add(r.exercise.id)
    return r
  })
}

// Which versions a row can be in (names in the dictionaries, labels.levelRanges).
export const LEVEL_RANGES: { min: Level; max: Level }[] = [
  { min: 1, max: 3 },
  { min: 2, max: 3 },
  { min: 3, max: 3 },
  { min: 1, max: 1 },
  { min: 2, max: 2 },
  { min: 1, max: 2 },
]
