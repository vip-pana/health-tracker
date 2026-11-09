import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType, InferResponseType } from 'hono/client'
import { api, unwrap } from './api'
import { parseDecimal } from './num'
import { intl, t } from './i18n'
import { PROFILE_RANGES, inRange, type EnergyWarning, type RangedField } from '@/shared/energy'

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

export const PLACES = (['palestra', 'casa', 'aperto'] as const).map((value) => ({ value, label: t.labels.places[value] }))

export const EXPERIENCE_LABELS = t.progress.experience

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

/** What is wrong with a typed number, or null when it is empty or within what the server accepts. */
export function rangeIssue(k: RangedField, raw: string) {
  if (raw.trim() === '') return null
  const v = parseDecimal(raw)
  return v != null && inRange(k, v) ? null : t.progress.ranges[k](PROFILE_RANGES[k][0], PROFILE_RANGES[k][1])
}

/** A safety limit on the daily target (EnergyResult.warnings), in the user's language. */
export function warningText(w: EnergyWarning) {
  const m = t.progress.warnings
  switch (w.code) {
    case 'rate_cap':
      return m.rate_cap(w.kgPerWeek.toLocaleString(intl, { minimumFractionDigits: 1, maximumFractionDigits: 1 }))
    case 'surplus_cap':
      return m.surplus_cap(w.kcal)
    case 'bmr_floor':
      return m.bmr_floor
    case 'low_carbs':
      return m.low_carbs
  }
}
