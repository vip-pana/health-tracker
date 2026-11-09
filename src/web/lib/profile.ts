import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType, InferResponseType } from 'hono/client'
import { api, unwrap } from './api'
import { parseDecimal } from './num'
import { PROFILE_RANGES, inRange, type RangedField } from '@/shared/energy'

export type ProfileSnapshot = InferResponseType<typeof api.profile.$get, 200>
export type ProfileInput = InferRequestType<typeof api.profile.$put>['json']

export const EQUIPMENT = [
  'bilanciere',
  'manubri',
  'kettlebell',
  'panca',
  'rack',
  'sbarra trazioni',
  'cavi e macchine',
  'elastici',
  'tappetino',
  'corda',
  'tapis roulant',
  'cyclette',
]

export const PLACES = [
  { value: 'palestra', label: 'Palestra' },
  { value: 'casa', label: 'Casa' },
  { value: 'aperto', label: "All'aperto" },
] as const

export const EXPERIENCE_LABELS = { principiante: 'Principiante', intermedio: 'Intermedio', avanzato: 'Avanzato' } as const

export const profileQuery = () => queryOptions({ queryKey: ['profile'], queryFn: async () => unwrap(await api.profile.$get()) })
export const useProfile = () => useQuery(profileQuery())

export function useSaveProfile() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (json: ProfileInput) => unwrap(await api.profile.$put({ json })),
    onSuccess: (snap) => {
      qc.setQueryData(['profile'], snap)
      // Targets changed: every screen that shows them must refresh.
      return Promise.all(['day', 'plans', 'progress', 'history'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
    },
  })
}

// Back to the computed target, dropping the coach's correction.
export function useResetAdjustment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => unwrap(await api.profile.adjustment.$delete()),
    onSuccess: () => Promise.all(['profile', 'day', 'plans', 'progress'].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

// Remembered so the setup wizard does not pop up again after "Salta".
export const ONBOARDING_SKIPPED = 'onboarding-skipped'

export type EquipmentByPlace = ProfileInput['equipmentByPlace']

const RANGE_TEXT: Record<RangedField, (min: number, max: number) => string> = {
  heightCm: (min, max) => `L'altezza va in centimetri, tra ${min} e ${max} (es. 178).`,
  weightKg: (min, max) => `Il peso va in kg, tra ${min} e ${max}.`,
  rateKgPerWeek: (min, max) => `Il ritmo va tra ${min} e ${max} kg a settimana.`,
  targetWeightKg: (min, max) => `Il peso obiettivo va in kg, tra ${min} e ${max}.`,
  trainingDaysPerWeek: (min, max) => `I giorni a settimana vanno da ${min} a ${max}.`,
  sessionMinutes: (min, max) => `I minuti a sessione vanno da ${min} a ${max}.`,
}

/** What is wrong with a typed number, or null when it is empty or within what the server accepts. */
export function rangeIssue(k: RangedField, raw: string) {
  if (raw.trim() === '') return null
  const v = parseDecimal(raw)
  return v != null && inRange(k, v) ? null : RANGE_TEXT[k](PROFILE_RANGES[k][0], PROFILE_RANGES[k][1])
}
