import { intl } from '@/web/lib/i18n'
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType, InferResponseType } from 'hono/client'
import { api, unwrap } from './api'

export type ProgressSummary = InferResponseType<typeof api.progress.$get, 200>
export type Measurement = InferResponseType<typeof api.progress.measurements.$get, 200>[number]
export type MeasurementInput = InferRequestType<(typeof api.progress.measurements)[':date']['$put']>['json']

export const MEASURE_LABELS = {
  waistCm: { label: 'Vita', unit: 'cm' },
  hipsCm: { label: 'Fianchi', unit: 'cm' },
  chestCm: { label: 'Petto', unit: 'cm' },
  armCm: { label: 'Braccio', unit: 'cm' },
  thighCm: { label: 'Coscia', unit: 'cm' },
  bodyFatPct: { label: 'Grasso', unit: '%' },
} as const
export type MeasureKey = keyof typeof MEASURE_LABELS

export const progressQuery = () => queryOptions({ queryKey: ['progress'], queryFn: async () => unwrap(await api.progress.$get()) })
export const useProgress = () => useQuery(progressQuery())

export const measurementsQuery = () =>
  queryOptions({ queryKey: ['progress', 'measurements'], queryFn: async () => unwrap(await api.progress.measurements.$get()) })
export const useMeasurements = () => useQuery(measurementsQuery())

export function useSaveMeasurements(date: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (json: MeasurementInput) => unwrap(await api.progress.measurements[':date'].$put({ param: { date }, json })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['progress'] }),
  })
}

export function useDeleteMeasurements() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (date: string) => unwrap(await api.progress.measurements[':date'].$delete({ param: { date } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['progress'] }),
  })
}

// "+1,5" / "−0,8" with Italian decimals.
export const signed = (n: number, digits = 1) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n).toLocaleString(intl, { maximumFractionDigits: digits })}`
