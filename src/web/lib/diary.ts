import { intl } from '@/web/lib/i18n'
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType, InferResponseType } from 'hono/client'
import { api, unwrap } from './api'

export type DayView = InferResponseType<(typeof api.diary.day)[':date']['$get'], 200>
export type DiaryEntry = DayView['entries'][number]
export type NewEntries = InferRequestType<(typeof api.diary.day)[':date']['entries']['$post']>['json']
export type EntryUpdate = InferRequestType<(typeof api.diary.entries)[':id']['$put']>['json']

// Local calendar date, not UTC: "today" must flip at the user's midnight.
export function todayISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const dateFmt = new Intl.DateTimeFormat(intl, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
export const formatDay = (date: string) => dateFmt.format(new Date(`${date}T12:00:00Z`))

export const dayQuery = (date: string) =>
  queryOptions({ queryKey: ['day', date], queryFn: async () => unwrap(await api.diary.day[':date'].$get({ param: { date } })) })

export const useDay = (date: string) => useQuery(dayQuery(date))

/*
  Diary changes feed history and progress: refresh all of it once the server answers. `optimistic`
  (when the change is simple enough to apply here) updates the cached day views at once, so the screen
  moves on the tap; a failed request puts them back.
*/
function useDiaryMutation<V, R>(fn: (v: V) => Promise<R>, optimistic?: (day: DayView, v: V) => DayView) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onMutate: async (v) => {
      if (!optimistic) return
      await qc.cancelQueries({ queryKey: ['day'] })
      const before = qc.getQueriesData<DayView>({ queryKey: ['day'] })
      qc.setQueriesData<DayView>({ queryKey: ['day'] }, (d) => d && optimistic(d, v))
      return before
    },
    onError: (_e, _v, before) => before?.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: () => Promise.all(['day', 'history', 'weights', 'progress', 'profile'].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

// Only the view of `date` changes (the other cached days stay as they are).
const onDay = (date: string, day: DayView, change: (day: DayView) => DayView) => (day.date === date ? change(day) : day)

export const useSetDayType = (date: string) =>
  useDiaryMutation(
    async (dayType: DayView['dayType']) => unwrap(await api.diary.day[':date'].type.$put({ param: { date }, json: { dayType } })),
    (day, dayType) => onDay(date, day, (d) => ({ ...d, dayType })),
  )

export const useAddEntries = (date: string) =>
  useDiaryMutation(async (json: NewEntries) => unwrap(await api.diary.day[':date'].entries.$post({ param: { date }, json })))

export const useUpdateEntry = () =>
  useDiaryMutation(async ({ id, json }: { id: number; json: EntryUpdate }) => unwrap(await api.diary.entries[':id'].$put({ param: { id: String(id) }, json })))

export const useDeleteEntry = () =>
  useDiaryMutation(
    async (id: number) => unwrap(await api.diary.entries[':id'].$delete({ param: { id: String(id) } })),
    (day, id) => ({ ...day, entries: day.entries.filter((e) => e.id !== id) }),
  )

export const useSaveWeight = (date: string) =>
  useDiaryMutation(
    async (json: { weightKg: number; note?: string | null }) => unwrap(await api.weights[':date'].$put({ param: { date }, json })),
    (day, json) => onDay(date, day, (d) => ({ ...d, weight: { weightKg: json.weightKg, note: json.note ?? null } })),
  )

export const useSkipMeal = (date: string) =>
  useDiaryMutation(
    async (json: { mealSlot: DiaryEntry['mealSlot']; skipped: boolean }) => unwrap(await api.diary.day[':date'].skip.$put({ param: { date }, json })),
    (day, { mealSlot, skipped }) =>
      onDay(date, day, (d) => ({ ...d, skipped: skipped ? [...d.skipped.filter((s) => s !== mealSlot), mealSlot] : d.skipped.filter((s) => s !== mealSlot) })),
  )

export type MealEstimate = InferResponseType<typeof api.coach.estimate.$post, 200>

// "Descrivi": the AI's dish-by-dish estimate of a described meal (nothing is saved here).
export const estimateMeal = async (text: string): Promise<MealEstimate> => unwrap(await api.coach.estimate.$post({ json: { text } }))
