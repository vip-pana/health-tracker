import { queryOptions, useQuery } from '@tanstack/react-query'
import type { InferResponseType } from 'hono/client'
import { api, unwrap } from './api'

export type WeighIn = InferResponseType<typeof api.weights.$get, 200>[number]

export const historyQuery = (from: string, to: string) =>
  queryOptions({ queryKey: ['history', from, to], queryFn: async () => unwrap(await api.diary.history.$get({ query: { from, to } })) })

export type Insights = InferResponseType<typeof api.diary.insights.$get, 200>

// The last 4 weeks in three answers (weekends, meals off plan, protein). Under 'history', so diary changes refresh it.
export const insightsQuery = () => queryOptions({ queryKey: ['history', 'insights'], queryFn: async () => unwrap(await api.diary.insights.$get()) })
export const useInsights = () => useQuery(insightsQuery())

export const useHistory = (from: string, to: string) => useQuery({ ...historyQuery(from, to), placeholderData: (prev) => prev })

export const useWeights = (from: string, to: string) =>
  useQuery({
    queryKey: ['weights', from, to],
    queryFn: async () => unwrap(await api.weights.$get({ query: { from, to } })),
  })
