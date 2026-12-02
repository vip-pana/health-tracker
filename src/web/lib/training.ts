import { useEffect } from 'react'
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType, InferResponseType } from 'hono/client'
import { api, OfflineError, unwrap } from './api'
import { useProfile } from './profile'
import { todayISO } from './diary'
import { prefetch } from './query'
import { anyPending, clientId, pendingFor, perform, readOffline, realId, startSync, tempId, todayFromCache } from './offline'
import { intl, t as text } from './i18n'
import { effortStep } from '@/shared/effort'
import { allDrillMedia, type Drill, type RoutineTip } from '@/shared/routines'
import { DEFAULT_HOLD_SEC, schemeText, equipmentAt, resolveDay, type ActivityId, type Place, type ProgressionNote } from '@/shared/training'
import { searchExercise } from '@/shared/exercise-names'

const t = api.training

export type Exercise = InferResponseType<typeof t.exercises.$get, 200>[number]
export type FullProgram = InferResponseType<(typeof t.programs)[':id']['$get'], 200>
export type ProgramDay = FullProgram['days'][number]
export type ProgramInput = InferRequestType<typeof t.programs.$post>['json']
export type TrainingToday = InferResponseType<(typeof t.today)[':date']['$get'], 200>
export type SessionView = InferResponseType<(typeof t.sessions)[':id']['$get'], 200>
export type SessionItem = SessionView['items'][number]
export type SetInput = InferRequestType<(typeof t.sessions)[':id']['sets']['$post']>['json']
export type StartInput = InferRequestType<typeof t.sessions.$post>['json']
export type TrainingStats = InferResponseType<typeof t.stats.$get, 200>
export type FinishInput = InferRequestType<(typeof t.sessions)[':id']['finish']['$post']>['json']
export type OfflinePack = InferResponseType<(typeof t.offline)[':date']['$get'], 200>

const id = (n: number) => ({ param: { id: String(n) } })

// The whole catalog, searched here (it is also there offline).
const exercisesQuery = () =>
  queryOptions({
    queryKey: ['training', 'exercises'],
    networkMode: 'always',
    queryFn: ({ queryKey, signal }) => readOffline(queryKey, signal, async (init) => unwrap(await t.exercises.$get({ query: {} }, { init }))),
  })
export const useExercises = (q: string) =>
  useQuery({
    ...exercisesQuery(),
    select: (all) => {
      const term = q.trim()
      // By name or another name ("pulldown" finds Lat machine).
      return term ? all.filter((e) => searchExercise(term, e)) : all
    },
  })

export const programsQuery = () => queryOptions({ queryKey: ['training', 'programs'], queryFn: async () => unwrap(await t.programs.$get()) })
export const usePrograms = () => useQuery(programsQuery())

// `programId` null: nothing to load (e.g. a coach draft that makes a new program rather than editing one).
export const useProgram = (programId: number | null) =>
  useQuery({
    queryKey: ['training', 'program', programId],
    queryFn: async () => unwrap(await t.programs[':id'].$get(id(programId!))),
    enabled: programId != null,
  })

// Offline: changes still to send are already in the cached copy; a day never loaded starts from the last one kept.
export const trainingTodayQuery = (date: string) =>
  queryOptions({
    queryKey: ['training', 'today', date],
    networkMode: 'always',
    queryFn: ({ queryKey, signal }) =>
      readOffline(queryKey, signal, async (init) => unwrap(await t.today[':date'].$get({ param: { date } }, { init })), {
        local: anyPending(),
        fallback: () => todayFromCache(date),
      }),
  })
export const useTrainingToday = (date: string) => useQuery(trainingTodayQuery(date))

// A session started offline (negative id) lives only here until the server has it.
export const useSession = (sessionId: number) =>
  useQuery({
    queryKey: ['training', 'session', sessionId],
    networkMode: 'always',
    queryFn: ({ queryKey, signal }) =>
      readOffline(
        queryKey,
        signal,
        async (init) => {
          if (realId(sessionId) < 0) throw new Error(text.training.session.notFound)
          return unwrap(await t.sessions[':id'].$get(id(realId(sessionId)), { init }))
        },
        { local: pendingFor(sessionId) || realId(sessionId) < 0 },
      ),
  })

// What a session needs to start with no connection (lib/offline.ts).
const offlinePackQuery = () =>
  queryOptions({
    queryKey: ['training', 'offline'],
    networkMode: 'always',
    staleTime: 5 * 60_000,
    queryFn: ({ queryKey, signal }) =>
      readOffline(queryKey, signal, async (init) => unwrap(await t.offline[':date'].$get({ param: { date: todayISO() } }, { init }))),
  })

/**
 * Keeps on the phone what a workout needs when the gym has no connection: the offline pack (refreshed
 * with every training change), Oggi, the catalog and the photos of the program's exercises; and
 * starts sending what was logged offline. Mounted once by the app layout.
 */
export function useOfflineReady() {
  const { data } = useQuery({ ...offlinePackQuery(), notifyOnChangeProps: ['data'] })
  useEffect(() => {
    startSync()
    prefetch(trainingTodayQuery(todayISO()))
    prefetch(exercisesQuery())
  }, [])
  useEffect(() => {
    if (data) cachePhotos(data)
  }, [data])
}

// The service worker keeps exercise photos once fetched (vite.config.ts): fetch the program's now.
const photosAsked = new Set<string>()
function cachePhotos(pack: OfflinePack) {
  if (!navigator.serviceWorker?.controller) return
  // The program's exercises, and the drills of the warm-ups and cool-downs (a few, the same for every program).
  const all = [...(pack.program?.days ?? []).flatMap((day) => day.exercises.map(({ exercise }) => exercise.media)), ...allDrillMedia()]
  for (const media of all) {
    if (!media || photosAsked.has(media)) continue
    photosAsked.add(media)
    for (const i of [0, 1]) void fetch(`/exercises/${media}/${i}.${media.startsWith('ek-') ? 'png' : 'jpg'}`).catch(() => {})
  }
}

export const trainingStatsQuery = (from: string, to: string) =>
  queryOptions({ queryKey: ['training', 'stats', from, to], queryFn: async () => unwrap(await t.stats.$get({ query: { from, to } })) })
export const useTrainingStats = (from: string, to: string) => useQuery({ ...trainingStatsQuery(from, to), placeholderData: (prev) => prev })

// Training changes move the diary (day type, target) too.
function useTrainingMutation<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all(['training', 'day', 'history', 'progress'].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

// Incline bench: the back rest angle, saved on the exercise so it is there next time.
export const useBenchAngle = (exerciseId: number) =>
  useTrainingMutation(async (deg: number) => unwrap(await t.exercises[':id']['bench-angle'].$put({ ...id(exerciseId), json: { deg } })))

// Programs are created only by the coach (approving a draft); here they are edited.
export const useSaveProgram = (programId: number) =>
  useTrainingMutation(async (json: ProgramInput) => unwrap(await t.programs[':id'].$put({ ...id(programId), json })))

// The whole program as the API wants it, so one edit = one PUT of the program with that change.
export function programToInput(full: FullProgram): ProgramInput {
  const { program, days } = full
  return {
    name: program.name,
    goal: program.goal,
    weeks: program.weeks,
    notes: program.notes,
    days: days.map((d) => ({
      id: d.id,
      name: d.name,
      weekday: d.weekday,
      exercises: d.exercises.map((e) => ({
        exerciseId: e.exerciseId,
        sets: e.sets,
        repsMin: e.repsMin,
        repsMax: e.repsMax,
        repsBySet: e.repsBySet,
        warmupSets: e.warmupSets,
        supersetWithNext: e.supersetWithNext,
        targetLoadKg: e.targetLoadKg,
        targetRpe: e.targetRpe,
        restSec: e.restSec,
        durationMin: e.durationMin,
        distanceKm: e.distanceKm,
        targetPace: e.targetPace,
        hrZone: e.hrZone,
        cardioType: e.cardioType,
        notes: e.notes,
        minLevel: e.minLevel,
        maxLevel: e.maxLevel,
      })),
    })),
  }
}

export const useActivateProgram = () => useTrainingMutation(async (programId: number) => unwrap(await t.programs[':id'].activate.$post(id(programId))))

// How many weeks the program lasts ("+2 settimane", "Imposta la durata").
export const useSetProgramWeeks = (programId: number) =>
  useTrainingMutation(async (weeks: number | null) => unwrap(await t.programs[':id'].weeks.$put({ ...id(programId), json: { weeks } })))

export const useDeleteProgram = () => useTrainingMutation(async (programId: number) => unwrap(await t.programs[':id'].$delete(id(programId))))

// Session changes go through lib/offline.ts: made here at once, sent when the server answers. They
// resolve right away (no network wait), so `networkMode: 'always'` (React Query would pause them offline).
const useSessionChange = <V>(fn: (v: V) => void) => useMutation({ networkMode: 'always', mutationFn: async (v: V) => fn(v) })

// Starts here (offline pack), else on the server (no pack yet, or a day the pack does not know).
export function useStartSession() {
  const qc = useQueryClient()
  return useMutation({
    networkMode: 'always',
    mutationFn: async (input: StartInput): Promise<{ id: number }> => {
      const json = { ...input, clientId: clientId() }
      const sessionId = tempId()
      try {
        perform({ kind: 'create', sessionId, json })
        return { id: sessionId }
      } catch (e) {
        if (!(e instanceof OfflineError)) throw e
      }
      const row = unwrap(await t.sessions.$post({ json }))
      await Promise.all(['training', 'day', 'history', 'progress'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
      return row
    },
  })
}

// An activity done outside the app, logged afterwards as a finished session.
export const useLogActivity = () =>
  useTrainingMutation(async (json: InferRequestType<(typeof t.sessions)['log']['$post']>['json']) => unwrap(await t.sessions.log.$post({ json })))

export const useAddSet = (sessionId: number) =>
  useSessionChange((json: SetInput) => perform({ kind: 'addSet', sessionId, setId: tempId(), json: { ...json, clientId: clientId(), at: Date.now() } }))

export const useDeleteSet = (sessionId: number) => useSessionChange((setId: number) => perform({ kind: 'deleteSet', sessionId, setId }))

// "Inizia" on a program day opened as a preview: the session clock starts.
export const useBeginSession = (sessionId: number) => useSessionChange(() => perform({ kind: 'begin', sessionId, at: Date.now() }))

export const useFinishSession = (sessionId: number) =>
  useSessionChange((json: Omit<FinishInput, 'at'>) => perform({ kind: 'finish', sessionId, json: { ...json, at: Date.now() } }))

// Gone from Oggi and the cache at once.
export const useDeleteSession = () => useSessionChange((sessionId: number) => perform({ kind: 'deleteSession', sessionId }))

// "3×6–10 @ 60 kg · rec 90 s" / "30 min · 5 km · 6:00/km · Z2"
type Prescribed = {
  sets?: number | null
  repsMin?: number | null
  repsMax?: number | null
  repsBySet?: number[] | null
  warmupSets?: number | null
  targetLoadKg?: number | null
  targetRpe?: number | null
  restSec?: number | null
  durationMin?: number | null
  distanceKm?: number | null
  targetPace?: string | null
  hrZone?: number | null
  cardioType?: string | null
}

// Prescription. Compact everywhere room is short: "3×8–12 · 60 kg · 90″", "3 serie · 45″", cardio
// "fondo lento · 20′ · 5 km · Z2". `long` spells it out for the session card: "3 serie × 8–12 rip · rec 90″".
// `brief` keeps only the volume, for the day card on Oggi: "3×8–12", "3×30–45 s", cardio "20′".
// `warmup` (default: with `long`) adds the ramp-up sets; the session card shows them on their own line.
export function targetLabel(
  e: Prescribed & { exercise: { kind: string; timed?: boolean; sided?: boolean } },
  { long = false, brief = false, warmup }: { long?: boolean; brief?: boolean; warmup?: boolean } = {},
) {
  if (e.exercise.kind === 'cardio' && brief) return e.durationMin ? `${e.durationMin}′` : e.distanceKm ? `${e.distanceKm} km` : (e.cardioType ?? '')
  if (e.exercise.kind === 'cardio')
    return [e.cardioType, e.durationMin && `${e.durationMin}′`, e.distanceKm && `${e.distanceKm} km`, e.targetPace, e.hrZone && `Z${e.hrZone}`]
      .filter(Boolean)
      .join(' · ')
  const w = text.training.target
  const timed = !!e.exercise.timed
  // A pyramid reads as its sets one by one ("12-10-8").
  const pyramid = e.repsBySet && e.repsBySet.length >= 2 ? schemeText(e.repsBySet) : null
  const reps =
    pyramid ?? (e.repsMin && e.repsMax && e.repsMin !== e.repsMax ? `${e.repsMin}–${e.repsMax}` : (e.repsMax ?? e.repsMin ?? (timed ? DEFAULT_HOLD_SEC : null)))
  const sets = (pyramid && e.repsBySet!.length) || (e.sets ?? '?')
  const head = long ? (reps ? w.setsTimes(sets, reps, timed) : w.sets(sets)) : reps ? `${sets}×${reps}${timed ? ' s' : ''}` : w.sets(sets)
  // Held positions: the range is seconds, so the rest gets its own word ("3×30–45 s · rec 45″").
  // Sided exercises: the numbers are the total, half per side.
  if (brief) return head
  const perSide = e.exercise.sided && reps ? (long ? w.halfPerSide : w.halfPerSideShort) : null
  return [
    head,
    perSide,
    (warmup ?? long) && e.warmupSets ? w.warmup(e.warmupSets) : null,
    e.targetLoadKg && `${e.targetLoadKg.toLocaleString(intl)} kg`,
    e.targetRpe && `RPE ${e.targetRpe}`,
    e.restSec && `${long || timed ? `${w.rest} ` : ''}${e.restSec}″`,
  ]
    .filter(Boolean)
    .join(' · ')
}

// --- Display of the codes and texts of shared/training.ts and shared/routines.ts.

// Which versions include a row, as shown next to it ("" = all three).
export function levelRangeLabel(min: number, max: number) {
  if (min === 1 && max === 3) return ''
  return (text.labels.levelRanges as Record<string, string>)[`${min}-${max}`] ?? text.labels.levelRangeOther(min, max)
}

// Logged activities store the Italian name of their activity as label (old free sessions: "Sessione libera"): show it
// in the current language. Program days keep their own name.
export function sessionLabel(s: { label: string; activity?: string | null }) {
  if (s.activity && s.activity in text.labels.activities) return text.labels.activities[s.activity as ActivityId]
  return !s.activity && s.label === 'Sessione libera' ? text.training.freeSession : s.label
}

// Equipment and muscles: fixed codes translated, anything the user typed shown as is.
export const equipmentLabel = (code: string) => (text.training.equipment as Record<string, string>)[code] ?? code
export const muscleLabel = (code: string) => (text.training.muscles as Record<string, string>)[code] ?? code

// Why the suggested load/reps, in words.
export const progressionNote = (note: ProgressionNote) => (text.training.notes[note.code] as (n: ProgressionNote) => string)(note)

export const drillText = (d: Drill) => text.training.drills[d.id]
export const routineTip = (tip: RoutineTip) =>
  tip.code === 'run'
    ? text.training.routine.tips.run()
    : tip.code === 'ramp_planned'
      ? text.training.routine.tips.ramp_planned(tip)
      : text.training.routine.tips.ramp(tip)

// Session effort (RPE) in words: { value 1–10, label, hint }, null if not rated.
export function effortText(rpe: number | null | undefined) {
  const v = effortStep(rpe)
  return v === null ? null : { value: v, ...text.labels.effort[v - 1]! }
}

// Weekday 1 (Monday) … 7 by name in the current language: "lunedì" / "Monday", short "lun" / "Mon".
export function weekdayName(n: number, width: 'long' | 'short' | 'narrow' = 'long') {
  // 2024-01-01 was a Monday.
  return new Date(Date.UTC(2024, 0, n, 12)).toLocaleDateString(intl, { weekday: width, timeZone: 'UTC' })
}
export const capitalize = (s: string) => s.charAt(0).toLocaleUpperCase(intl) + s.slice(1)

export const useSwap = (sessionId: number) =>
  useSessionChange((json: { plannedExerciseId: number; exerciseId: number | null }) => perform({ kind: 'swap', sessionId, ...json }))

export const useSkip = (sessionId: number) =>
  useSessionChange((json: { plannedExerciseId: number; skipped: boolean }) => perform({ kind: 'skip', sessionId, ...json }))

export const useRoutineDone = (sessionId: number) =>
  useSessionChange((json: { part: 'warmup' | 'cooldown'; done: boolean }) => perform({ kind: 'routine', sessionId, ...json }))

export type Resolved = { name: string; media: string | null; insteadOf: string | null; missing: boolean }

/**
 * How a day's planned exercises are done at `place`: each one itself, its best same-movement
 * alternative with the equipment there ("al posto di", not repeated within the day), or nothing
 * doable ("da saltare"). Same rule the session uses.
 */
export function usePlaceResolver(place: Place | null) {
  const { data: catalog } = useExercises('')
  const byPlace = useProfile().data?.profile?.equipmentByPlace ?? {}
  return (planned: { exerciseId: number; name: string; media?: string | null }[]): Resolved[] => {
    const found = planned.map((p) => catalog?.find((e) => e.id === p.exerciseId))
    if (!place || !catalog || found.some((f) => !f))
      return planned.map((p, i) => ({ name: found[i]?.name ?? p.name, media: found[i]?.media ?? p.media ?? null, insteadOf: null, missing: false }))
    return resolveDay(found as NonNullable<(typeof found)[number]>[], catalog, equipmentAt(place, byPlace)).map((r, i) => ({
      name: r.exercise.name,
      media: r.exercise.media,
      insteadOf: r.substituted ? found[i]!.name : null,
      missing: r.missing,
    }))
  }
}
