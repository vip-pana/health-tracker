import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType, InferResponseType } from 'hono/client'
import { api, unwrap } from './api'
import { intl } from './i18n'

export type PlanSummary = InferResponseType<typeof api.plans.$get, 200>[number]
export type FullPlan = InferResponseType<(typeof api.plans)[':id']['$get'], 200>
export type PlanOption = FullPlan['slots'][number]['options'][number]
export type PlanInput = InferRequestType<typeof api.plans.$post>['json']

// Weekday names in the app's language, Monday first (2024-01-01 was a Monday); capitalised, as Italian writes them lowercase.
const weekdayNames = (weekday: 'long' | 'short') => {
  const fmt = new Intl.DateTimeFormat(intl, { weekday, timeZone: 'UTC' })
  return Array.from({ length: 7 }, (_, i) => {
    const name = fmt.format(new Date(Date.UTC(2024, 0, 1 + i)))
    return name.charAt(0).toUpperCase() + name.slice(1)
  })
}
export const WEEKDAYS = weekdayNames('long')
export const WEEKDAYS_SHORT = weekdayNames('short')

const id = (n: number) => ({ param: { id: String(n) } })

export const plansQuery = () => queryOptions({ queryKey: ['plans', 'list'], queryFn: async () => unwrap(await api.plans.$get()) })
export const usePlans = () => useQuery(plansQuery())

export const activePlanQuery = () => queryOptions({ queryKey: ['plans', 'active'], queryFn: async () => unwrap(await api.plans.active.$get()) })
export const useActivePlan = () => useQuery(activePlanQuery())

export const planQuery = (planId: number) => queryOptions({ queryKey: ['plans', planId], queryFn: async () => unwrap(await api.plans[':id'].$get(id(planId))) })
export const usePlan = (planId: number) => useQuery(planQuery(planId))

// Plans feed the day view too, so every change refreshes both.
function usePlanMutation<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ['plans'] }), qc.invalidateQueries({ queryKey: ['day'] })]),
  })
}

export const useSavePlan = (planId?: number) =>
  usePlanMutation(async (json: PlanInput) => (planId ? unwrap(await api.plans[':id'].$put({ ...id(planId), json })) : unwrap(await api.plans.$post({ json }))))

export const useActivatePlan = () => usePlanMutation(async (planId: number) => unwrap(await api.plans[':id'].activate.$post(id(planId))))

export const useDeletePlan = () => usePlanMutation(async (planId: number) => unwrap(await api.plans[':id'].$delete(id(planId))))

export const useCreateOption = (planId: number) =>
  usePlanMutation(async (json: InferRequestType<(typeof api.plans)[':id']['options']['$post']>['json']) =>
    unwrap(await api.plans[':id'].options.$post({ ...id(planId), json })),
  )

export const useSaveOption = (optionId: number) =>
  usePlanMutation(async (json: InferRequestType<(typeof api.plans.options)[':id']['$put']>['json']) =>
    unwrap(await api.plans.options[':id'].$put({ ...id(optionId), json })),
  )

export const useDuplicateOption = () => usePlanMutation(async (optionId: number) => unwrap(await api.plans.options[':id'].duplicate.$post(id(optionId))))

export const useDeleteOption = () => usePlanMutation(async (optionId: number) => unwrap(await api.plans.options[':id'].$delete(id(optionId))))

export const useSetCell = (planId: number) =>
  usePlanMutation(async (json: InferRequestType<(typeof api.plans)[':id']['schedule']['$put']>['json']) =>
    unwrap(await api.plans[':id'].schedule.$put({ ...id(planId), json })),
  )

export type ShoppingList = InferResponseType<(typeof api.plans)[':id']['shopping']['$get'], 200>
export type ShoppingLine = ShoppingList['aisles'][number]['lines'][number]

// Shopping list of the plan for the given weekdays (1 = Monday).
export const useShopping = (planId: number | null, days: number[]) =>
  useQuery({
    queryKey: ['plans', planId, 'shopping', days.join(',')],
    queryFn: async () => unwrap(await api.plans[':id'].shopping.$get({ ...id(planId!), query: { days: days.join(',') } })),
    enabled: planId !== null,
  })
