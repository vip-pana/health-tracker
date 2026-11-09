import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType, InferResponseType } from 'hono/client'
import { api, unwrap } from './api'
import { useProfile } from './profile'
import { DEFAULT_HOLD_SEC, equipmentAt, resolveDay, type Place } from '@/shared/training'

const t = api.training

export type Exercise = InferResponseType<typeof t.exercises.$get, 200>[number]
export type FullProgram = InferResponseType<(typeof t.programs)[':id']['$get'], 200>
export type ProgramDay = FullProgram['days'][number]
export type ProgramInput = InferRequestType<typeof t.programs.$post>['json']
export type TrainingToday = InferResponseType<(typeof t.today)[':date']['$get'], 200>
export type SessionView = InferResponseType<(typeof t.sessions)[':id']['$get'], 200>
export type SessionItem = SessionView['items'][number]
export type SetInput = InferRequestType<(typeof t.sessions)[':id']['sets']['$post']>['json']

const id = (n: number) => ({ param: { id: String(n) } })

export const useExercises = (q: string) =>
  useQuery({
    queryKey: ['training', 'exercises', q],
    queryFn: async () => unwrap(await t.exercises.$get({ query: { q } })),
    placeholderData: (prev) => prev,
  })

export const programsQuery = () => queryOptions({ queryKey: ['training', 'programs'], queryFn: async () => unwrap(await t.programs.$get()) })
export const usePrograms = () => useQuery(programsQuery())

export const useProgram = (programId: number) =>
  useQuery({ queryKey: ['training', 'program', programId], queryFn: async () => unwrap(await t.programs[':id'].$get(id(programId))) })

export const trainingTodayQuery = (date: string) =>
  queryOptions({ queryKey: ['training', 'today', date], queryFn: async () => unwrap(await t.today[':date'].$get({ param: { date } })) })
export const useTrainingToday = (date: string) => useQuery(trainingTodayQuery(date))

export const useSession = (sessionId: number) =>
  useQuery({ queryKey: ['training', 'session', sessionId], queryFn: async () => unwrap(await t.sessions[':id'].$get(id(sessionId))) })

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

export const useCreateExercise = () =>
  useTrainingMutation(async (json: InferRequestType<typeof t.exercises.$post>['json']) => unwrap(await t.exercises.$post({ json })))

export const useSaveProgram = (programId?: number) =>
  useTrainingMutation(async (json: ProgramInput) =>
    programId ? unwrap(await t.programs[':id'].$put({ ...id(programId), json })) : unwrap(await t.programs.$post({ json })),
  )

export const useActivateProgram = () => useTrainingMutation(async (programId: number) => unwrap(await t.programs[':id'].activate.$post(id(programId))))

export const useDeleteProgram = () => useTrainingMutation(async (programId: number) => unwrap(await t.programs[':id'].$delete(id(programId))))

export const useStartSession = () =>
  useTrainingMutation(async (json: InferRequestType<typeof t.sessions.$post>['json']) => unwrap(await t.sessions.$post({ json })))

// An activity done outside the app, logged afterwards as a finished session.
export const useLogActivity = () =>
  useTrainingMutation(async (json: InferRequestType<(typeof t.sessions)['log']['$post']>['json']) => unwrap(await t.sessions.log.$post({ json })))

export const useAddSet = (sessionId: number) =>
  useTrainingMutation(async (json: SetInput) => unwrap(await t.sessions[':id'].sets.$post({ ...id(sessionId), json })))

export const useDeleteSet = () => useTrainingMutation(async (setId: number) => unwrap(await t.sets[':id'].$delete(id(setId))))

export const useFinishSession = (sessionId: number) =>
  useTrainingMutation(async (json: InferRequestType<(typeof t.sessions)[':id']['finish']['$post']>['json']) =>
    unwrap(await t.sessions[':id'].finish.$post({ ...id(sessionId), json })),
  )

// Deleting a session drops it from Oggi right away (no "in corso" card lingering while it refetches).
export function useDeleteSession() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (sessionId: number) => unwrap(await t.sessions[':id'].$delete(id(sessionId))),
    onMutate: async (sessionId) => {
      await qc.cancelQueries({ queryKey: ['training', 'today'] })
      qc.setQueriesData<TrainingToday>({ queryKey: ['training', 'today'] }, (d) => d && { ...d, sessions: d.sessions.filter((s) => s.id !== sessionId) })
    },
    onSettled: (_r, _e, sessionId) => {
      qc.removeQueries({ queryKey: ['training', 'session', sessionId] })
      return Promise.all(['training', 'day', 'history', 'progress'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
    },
  })
}

// "3×6–10 @ 60 kg · rec 90 s" / "30 min · 5 km · 6:00/km · Z2"
type Prescribed = {
  sets?: number | null
  repsMin?: number | null
  repsMax?: number | null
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
export function targetLabel(e: Prescribed & { exercise: { kind: string; timed?: boolean; sided?: boolean } }, { long = false } = {}) {
  if (e.exercise.kind === 'cardio')
    return [e.cardioType, e.durationMin && `${e.durationMin}′`, e.distanceKm && `${e.distanceKm} km`, e.targetPace, e.hrZone && `Z${e.hrZone}`]
      .filter(Boolean)
      .join(' · ')
  const timed = !!e.exercise.timed
  const reps = e.repsMin && e.repsMax && e.repsMin !== e.repsMax ? `${e.repsMin}–${e.repsMax}` : (e.repsMax ?? e.repsMin ?? (timed ? DEFAULT_HOLD_SEC : null))
  const sets = e.sets ?? '?'
  const head = long
    ? reps
      ? `${sets} serie × ${reps} ${timed ? 's' : 'rip'}`
      : `${sets} serie`
    : reps
      ? `${sets}×${reps}${timed ? ' s' : ''}`
      : `${sets} serie`
  // Held positions: the range is seconds, so the rest gets its own word ("3×30–45 s · rec 45″").
  // Sided exercises: the numbers are the total, half per side.
  const perSide = e.exercise.sided && reps ? (long ? 'metà per lato' : '½ per lato') : null
  return [
    head,
    perSide,
    e.targetLoadKg && `${e.targetLoadKg} kg`,
    e.targetRpe && `RPE ${e.targetRpe}`,
    e.restSec && `${long || timed ? 'rec ' : ''}${e.restSec}″`,
  ]
    .filter(Boolean)
    .join(' · ')
}

export const useSwap = (sessionId: number) =>
  useTrainingMutation(async (json: InferRequestType<(typeof t.sessions)[':id']['swap']['$put']>['json']) =>
    unwrap(await t.sessions[':id'].swap.$put({ ...id(sessionId), json })),
  )

export const useRoutineDone = (sessionId: number) =>
  useTrainingMutation(async (json: InferRequestType<(typeof t.sessions)[':id']['routine']['$put']>['json']) =>
    unwrap(await t.sessions[':id'].routine.$put({ ...id(sessionId), json })),
  )

export type Resolved = { name: string; insteadOf: string | null; missing: boolean }

/**
 * How a day's planned exercises are done at `place`: each one itself, its best same-movement
 * alternative with the equipment there ("al posto di", not repeated within the day), or nothing
 * doable ("da saltare"). Same rule the session uses.
 */
export function usePlaceResolver(place: Place | null) {
  const { data: catalog } = useExercises('')
  const byPlace = useProfile().data?.profile?.equipmentByPlace ?? {}
  return (planned: { exerciseId: number; name: string }[]): Resolved[] => {
    const found = planned.map((p) => catalog?.find((e) => e.id === p.exerciseId))
    if (!place || !catalog || found.some((f) => !f)) return planned.map((p, i) => ({ name: found[i]?.name ?? p.name, insteadOf: null, missing: false }))
    return resolveDay(found as NonNullable<(typeof found)[number]>[], catalog, equipmentAt(place, byPlace)).map((r, i) => ({
      name: r.exercise.name,
      insteadOf: r.substituted ? found[i]!.name : null,
      missing: r.missing,
    }))
  }
}
