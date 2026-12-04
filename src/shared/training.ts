// Training rules computed by code (progression, estimates). The AI coach proposes programs;
// it does not decide the next load.

// The longest program text read from a trainer's PDF the coach takes (a few pages; more is not a program).
export const IMPORT_TEXT_MAX = 40_000
// Photos or screenshots of one program read in one go (or the first pages of a scanned PDF).
export const IMPORT_IMAGES_MAX = 4

export type ExerciseKind = 'pesi' | 'corpo_libero' | 'cardio'

export type Target = {
  sets: number | null
  repsMin: number | null
  repsMax: number | null
  targetLoadKg: number | null
  // Reps set by set (a pyramid): see setReps().
  repsBySet?: number[] | null
}

/*
  Reps that change set by set ("12-10-8", "8-6-6-4") are kept as one number per set. The row's sets and
  range follow from them, so everything that reads only sets/repsMin/repsMax (estimates, the coach,
  older screens) still reads a sensible "3 × 8–12".
*/
export function setReps<T extends { sets?: number | null; repsMin?: number | null; repsMax?: number | null; repsBySet?: number[] | null }>(row: T): T {
  const steps = row.repsBySet
  if (!steps || steps.length < 2) return { ...row, repsBySet: null }
  return { ...row, sets: steps.length, repsMin: Math.min(...steps), repsMax: Math.max(...steps) }
}

/** The reps to aim for in set `n` (1 = the first): its own number in a pyramid, else the top of the range. */
export const repsForSet = (t: { repsBySet?: number[] | null; repsMin?: number | null; repsMax?: number | null }, n: number) =>
  t.repsBySet?.length ? (t.repsBySet[n - 1] ?? t.repsBySet.at(-1)!) : (t.repsMax ?? t.repsMin ?? null)

export const schemeText = (steps: number[]) => steps.join('-')

/**
 * The ramp-up sets the trainer asked for before the work sets ("2 serie di avvicinamento"): lighter
 * and shorter as they near the working load (2 sets: 50% × 8, 75% × 4). Loads only when the working
 * load is known, rounded to 2.5 kg. Suggested on the card, not logged.
 */
export function warmupLadder(count: number, workLoadKg: number | null) {
  const n = Math.min(Math.max(Math.round(count), 0), 5)
  const ladders: Record<number, [number, number][]> = {
    1: [[0.5, 8]],
    2: [
      [0.5, 8],
      [0.75, 4],
    ],
    3: [
      [0.4, 8],
      [0.6, 5],
      [0.8, 3],
    ],
    4: [
      [0.4, 8],
      [0.55, 5],
      [0.7, 3],
      [0.85, 2],
    ],
    5: [
      [0.4, 8],
      [0.5, 6],
      [0.65, 4],
      [0.75, 3],
      [0.85, 2],
    ],
  }
  return (ladders[n] ?? []).map(([pct, reps]) => {
    const load = workLoadKg ? roundTo(workLoadKg * pct, 2.5) : 0
    return { reps, loadKg: load > 0 ? load : null }
  })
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
  // Reps set by set ("12-10-8").
  | { code: 'pyr_target'; scheme: string }
  | { code: 'pyr_bw_done'; scheme: string }
  | { code: 'pyr_hard'; scheme: string; rpe: number | null }
  | { code: 'pyr_up'; scheme: string; step: number; easy: boolean }
  | { code: 'pyr_same'; scheme: string; step: number }

// `loadsBySet`: a pyramid's load for each set (last time's, plus the step when it is time to go up).
export type Suggestion = { loadKg: number | null; reps: number | null; loadsBySet?: (number | null)[]; note: ProgressionNote }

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
  if (target.repsBySet && target.repsBySet.length >= 2) return pyramidProgression(kind, compound, target.repsBySet, target.targetLoadKg, last, lastRpe)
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

/**
 * Reps set by set: the same double progression, set against set. Every set reached its own reps
 * (12, then 10, then 8) → each set's load goes up by the step next time; otherwise the same loads.
 */
function pyramidProgression(
  kind: ExerciseKind,
  compound: boolean,
  steps: number[],
  targetLoad: number | null,
  last: DoneSet[],
  lastRpe: number | null,
): Suggestion {
  const scheme = schemeText(steps)
  const first = steps[0]!
  if (!last.length) {
    if (kind === 'corpo_libero') return { loadKg: null, reps: first, note: { code: 'first_bodyweight' } }
    return { loadKg: targetLoad, reps: first, note: { code: 'first_load' } }
  }
  const effort = effortOf(lastRpe)
  const lastLoad = Math.max(...last.map((s) => s.loadKg ?? 0))
  const hit = last.length >= steps.length && steps.every((reps, i) => (last[i]!.reps ?? 0) >= reps)
  if (kind === 'pesi' && lastLoad === 0) return { loadKg: targetLoad, reps: first, note: { code: 'no_load' } }
  if (kind === 'corpo_libero' || lastLoad === 0)
    return { loadKg: null, reps: first, note: hit && effort !== 'hard' ? { code: 'pyr_bw_done', scheme } : { code: 'pyr_target', scheme } }
  const base = compound ? Math.max(2.5, roundTo(lastLoad * 0.05, 2.5)) : 2.5
  // Each set's load of last time (a set not done then takes the last one done).
  const loads = (add: number) =>
    steps.map((_, i) => {
      const kg = last[i]?.loadKg ?? last.at(-1)?.loadKg ?? null
      return kg ? kg + add : null
    })
  if (hit && effort === 'hard') return { loadKg: lastLoad, reps: first, loadsBySet: loads(0), note: { code: 'pyr_hard', scheme, rpe: lastRpe } }
  if (hit) {
    const step = effort === 'easy' ? base * 2 : base
    return { loadKg: lastLoad + step, reps: first, loadsBySet: loads(step), note: { code: 'pyr_up', scheme, step, easy: effort === 'easy' } }
  }
  return { loadKg: lastLoad, reps: first, loadsBySet: loads(0), note: { code: 'pyr_same', scheme, step: base } }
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

// --- Activities logged afterwards ("Registra attività"): what was done outside the app.
// `exercise` = catalog exercise logged in the session (minutes, km, HR); `met` estimates kcal when
// there are no km. Older sessions may carry activities removed since (padel, swim…): they keep their
// stored label and kcal.
export const ACTIVITIES = [
  { id: 'corsa', label: 'Corsa', met: 9.8, exercise: 'Corsa — fondo lento' },
  { id: 'camminata', label: 'Camminata', met: 4.3, exercise: 'Camminata veloce' },
  { id: 'bici', label: 'Bici', met: 7.5, exercise: 'Cyclette' },
] as const satisfies readonly { id: string; label: string; met: number; exercise: string }[]
export type ActivityId = (typeof ACTIVITIES)[number]['id']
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

// The versions a program row is in after tapping one of Corto/Medio/Lungo. A row's versions stay one
// run (versions are nested), so a tap outside the run stretches it to that version, a tap on an end
// drops that version, and the middle of the run (or its only version) stays as it is.
export function toggleLevel(row: { minLevel: number; maxLevel: number }, level: Level): { minLevel: number; maxLevel: number } {
  const { minLevel, maxLevel } = row
  if (level < minLevel) return { minLevel: level, maxLevel }
  if (level > maxLevel) return { minLevel, maxLevel: level }
  if (minLevel === maxLevel) return row
  if (level === minLevel) return { minLevel: minLevel + 1, maxLevel }
  if (level === maxLevel) return { minLevel, maxLevel: maxLevel - 1 }
  return row
}

// What a row starts with when an exercise is added to a program by hand: a run lasts, a hold is
// timed, multi-joint lifts get fewer reps and longer rests than isolation work.
export function defaultPrescription(ex: { kind: ExerciseKind; timed?: boolean | null; compound?: boolean | null }) {
  if (ex.kind === 'cardio') return { durationMin: 30 }
  if (ex.timed) return { sets: 3, repsMin: 30, repsMax: 45, restSec: 45 }
  if (ex.compound) return ex.kind === 'pesi' ? { sets: 3, repsMin: 6, repsMax: 10, restSec: 120 } : { sets: 3, repsMin: 8, repsMax: 12, restSec: 90 }
  return { sets: 3, repsMin: 12, repsMax: 15, restSec: 60 }
}

/*
  A program day's rows as the program page lists them for one version. The same exercise repeated
  with versions that don't overlap (a run of 15'/25'/35') is one entry; `current` is its row in this
  version, or null when the exercise is not in it. Entries in this version come first, in the order
  they are done; the others follow, in program order.
*/
export function programEntries<T extends { exerciseId: number; minLevel: number; maxLevel: number }>(rows: T[], level: Level) {
  type Member = { row: T; index: number }
  const entries: Member[][] = []
  rows.forEach((row, index) => {
    const same = entries.find((g) => g[0]!.row.exerciseId === row.exerciseId && g.every((m) => m.row.maxLevel < row.minLevel || row.maxLevel < m.row.minLevel))
    if (same) same.push({ row, index })
    else entries.push([{ row, index }])
  })
  const shaped = entries.map((members) => {
    const current = members.find((m) => inLevel(m.row, level)) ?? null
    return { members: [...members].sort((a, b) => a.row.minLevel - b.row.minLevel), current, at: (current ?? members[0]!).index }
  })
  const by = (a: { at: number }, b: { at: number }) => a.at - b.at
  return [...shaped.filter((e) => e.current).sort(by), ...shaped.filter((e) => !e.current).sort(by)]
}

type DayLike = {
  exercises: {
    exerciseId: number
    sets?: number | null
    restSec?: number | null
    durationMin?: number | null
    distanceKm?: number | null
    minLevel?: number
    maxLevel?: number
    supersetWithNext?: boolean | null
  }[]
}

// Rough session length of one version of a day: ~45 s per set plus rest, cardio as planned, plus
// 10 min for the warm-up and cool-down the app adds (shared/routines.ts: ~4–6 min each). In a
// superset the rest comes only after the round, so a row paired with the next one rests nothing.
export function estimateMinutes(day: DayLike, kinds: Map<number, string>, level: Level = 3) {
  let sec = 600
  for (const e of day.exercises) {
    if (!inLevel({ minLevel: e.minLevel ?? 1, maxLevel: e.maxLevel ?? 3 }, level)) continue
    if (kinds.get(e.exerciseId) === 'cardio') sec += (e.durationMin ?? (e.distanceKm ? e.distanceKm * 6.5 : 20)) * 60
    else sec += (e.sets ?? 3) * (45 + (e.supersetWithNext ? 0 : (e.restSec ?? 90)))
  }
  return Math.round(sec / 60)
}

// --- Places and equipment
export type Place = 'palestra' | 'casa' | 'aperto'

// Equipment available at a place; null = everything (a gym).
export function equipmentAt(place: Place, byPlace: Partial<Record<'casa' | 'aperto', string[]>>) {
  return place === 'palestra' ? null : new Set(byPlace[place] ?? [])
}

type Ex = { id: number; name: string; kind: string; compound: boolean; timed?: boolean; pattern: string | null; equipment: string[] }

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
        Number(!b.timed === !exercise.timed) - Number(!a.timed === !exercise.timed) ||
        Number(b.compound === exercise.compound) - Number(a.compound === exercise.compound) ||
        a.name.localeCompare(b.name),
    )
}

// The exercise to actually do here: the planned one if possible, else its best alternative
// (skipping ids in `taken`, unless nothing else is left). A held position (wall sit) stands in for
// reps (leg press) only when nothing done in reps is left: repeating one is better.
export function resolveExercise<E extends Ex>(exercise: E, catalog: E[], available: Set<string> | null, taken: Set<number> = new Set()) {
  if (doableWith(exercise, available)) return { exercise, substituted: false, missing: false }
  const alts = alternativesFor(exercise, catalog, available)
  const alike = alts.filter((a) => !a.timed === !exercise.timed)
  const pool = alike.length ? alike : alts
  const alt = pool.find((a) => !taken.has(a.id)) ?? pool[0]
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

/*
  What a finished exercise came to, for its "done" card: the sets in short and, against the last time
  the same exercise was done, what moved (the heaviest load first, else the reps or seconds in total).
  Codes and numbers only: the page writes the words.
*/
type DoneSetLike = { reps: number | null; loadKg: number | null; durationMin?: number | null; distanceKm?: number | null; avgHr?: number | null }
export type DoneResult =
  | { kind: 'reps'; reps: number[]; loads: number[]; total: number; volume: number; delta: { load: number } | { reps: number } | null }
  | { kind: 'hold'; secs: number[]; total: number; delta: { secs: number } | null }
  | { kind: 'cardio'; minutes: number; km: number | null; avgHr: number | null }

export function doneResult(kind: ExerciseKind, timed: boolean, sets: DoneSetLike[], last: DoneSetLike[] = []): DoneResult {
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
  if (kind === 'cardio') {
    const km = sum(sets.map((x) => x.distanceKm ?? 0))
    const hrs = sets.flatMap((x) => (x.avgHr ? [x.avgHr] : []))
    return {
      kind: 'cardio',
      minutes: sum(sets.map((x) => x.durationMin ?? 0)),
      km: km || null,
      avgHr: hrs.length ? Math.round(sum(hrs) / hrs.length) : null,
    }
  }
  const reps = sets.map((x) => x.reps ?? 0)
  const before = last.map((x) => x.reps ?? 0)
  if (timed) {
    const total = sum(reps)
    return { kind: 'hold', secs: reps, total, delta: before.length && total !== sum(before) ? { secs: total - sum(before) } : null }
  }
  const loads = [...new Set(sets.flatMap((x) => (x.loadKg ? [x.loadKg] : [])))]
  const top = Math.max(0, ...loads)
  const lastTop = Math.max(0, ...last.map((x) => x.loadKg ?? 0))
  const total = sum(reps)
  let delta: { load: number } | { reps: number } | null = null
  if (last.length && top !== lastTop) delta = { load: Math.round((top - lastTop) * 100) / 100 }
  else if (last.length && total !== sum(before)) delta = { reps: total - sum(before) }
  const volume = Math.round(sum(sets.map((x) => (x.reps ?? 0) * (x.loadKg ?? 0))) * 10) / 10
  return { kind: 'reps', reps, loads: loads.sort((a, b) => a - b), total, volume, delta }
}

/**
 * The supersets of a day, rows in order: for each row the [first, last] index of its superset, null
 * when done alone. A row paired with the next (`supersetWithNext`) chains to it only when that one is
 * really the next row of the day (`position`, when known): a version that leaves a row out breaks the
 * pair rather than pairing with whatever comes after.
 */
export function supersetGroups(rows: ({ supersetWithNext?: boolean | null; position?: number } | null)[]) {
  const linked = (i: number) => {
    const a = rows[i]
    const b = rows[i + 1]
    return !!a?.supersetWithNext && !!b && (a.position == null || b.position == null || b.position === a.position + 1)
  }
  const out: ([number, number] | null)[] = rows.map(() => null)
  for (let i = 0; i < rows.length; i++) {
    if (!linked(i)) continue
    let end = i
    while (linked(end)) end++
    for (let k = i; k <= end; k++) out[k] = [i, end]
    i = end
  }
  return out
}

/**
 * Where a superset goes after a set of exercise `i` (indices of its exercises in `members`, in order;
 * `left(k)`: exercise k still has sets to do, the one just logged counted): straight on to the next
 * partner with sets left (no rest); else, the round over, rest and start the next round from the
 * first one with sets left; else the superset is done.
 */
export function supersetStep(members: number[], i: number, left: (k: number) => boolean): { to: 'partner' | 'round'; at: number } | { to: 'done' } {
  const partner = members.find((k) => k > i && left(k))
  if (partner !== undefined) return { to: 'partner', at: partner }
  const round = members.find(left)
  return round !== undefined ? { to: 'round', at: round } : { to: 'done' }
}

/*
  The coach sees exercises by numeric id (and a session's exercises by "slot") and sometimes writes one into
  a note or a reply ("usa Rematore con manubrio (id 12)", "già fatto (slot 31)"): an id means nothing to
  the person, so notes and replies are shown and saved without them.
*/
export function withoutIds(text: string | null): string | null {
  if (!text) return text
  const out = text
    .replace(/\s*[([]\s*(?:(?:exercise)?\s*id|slot)\s*[:=#]?\s*\d+\s*[)\]]/gi, '')
    .replace(/\s*,?\s*\bexerciseId\s*[:=]?\s*\d+/gi, '')
    .trim()
  return out || null
}
