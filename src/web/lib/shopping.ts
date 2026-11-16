import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferResponseType } from 'hono/client'
import { api, unwrap } from './api'

// Items added by hand to the shopping list (not from the plan), kept on the server.
export type ShoppingItem = InferResponseType<typeof api.shopping.$get, 200>[number]

const key = ['shopping-items']
const id = (n: number) => ({ param: { id: String(n) } })

export const useShoppingItems = () => useQuery({ queryKey: key, queryFn: async () => unwrap(await api.shopping.$get()) })

// Changes show at once (the list is used in the shop, often on a weak signal); the server's copy follows.
function useItemsMutation<T>(fn: (v: T) => Promise<unknown>, apply: (items: ShoppingItem[], v: T) => ShoppingItem[]) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onMutate: async (v: T) => {
      await qc.cancelQueries({ queryKey: key })
      const before = qc.getQueryData<ShoppingItem[]>(key)
      if (before) qc.setQueryData(key, apply(before, v))
      return { before }
    },
    onError: (_e, _v, ctx) => ctx?.before && qc.setQueryData(key, ctx.before),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
}

export const useAddShoppingItem = () =>
  useItemsMutation(
    async (name: string) => unwrap(await api.shopping.$post({ json: { name } })),
    (items, name) => [...items, { id: -Date.now(), userId: 0, name, done: false, createdAt: '', updatedAt: '' }],
  )

export const useToggleShoppingItem = () =>
  useItemsMutation(
    async ({ itemId, done }: { itemId: number; done: boolean }) => unwrap(await api.shopping[':id'].$patch({ ...id(itemId), json: { done } })),
    (items, { itemId, done }) => items.map((i) => (i.id === itemId ? { ...i, done } : i)),
  )

export const useDeleteShoppingItem = () =>
  useItemsMutation(
    async (itemId: number) => unwrap(await api.shopping[':id'].$delete(id(itemId))),
    (items, itemId) => items.filter((i) => i.id !== itemId),
  )

export const useClearDoneShoppingItems = () =>
  useItemsMutation(
    async () => unwrap(await api.shopping.done.$delete()),
    (items) => items.filter((i) => !i.done),
  )
