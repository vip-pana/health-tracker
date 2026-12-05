import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { FeedbackStatus, FeedbackType } from '@/shared/feedback'
import { api, unwrap } from './api'

// Reports to the team: anyone sends one (Impostazioni, or a card in the chat); the admins list them and set their status.
const f = api.feedback

export const useSendFeedback = () =>
  useMutation({ mutationFn: async (json: { type: FeedbackType; text: string; page?: string | null }) => unwrap(await f.$post({ json })) })

export const useAllFeedback = (enabled = true) => useQuery({ queryKey: ['feedback'], queryFn: async () => unwrap(await f.all.$get()), enabled })

export const useSetFeedbackStatus = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, status }: { id: number; status: FeedbackStatus }) =>
      unwrap(await f[':id'].$patch({ param: { id: String(id) }, json: { status } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['feedback'] }),
  })
}
