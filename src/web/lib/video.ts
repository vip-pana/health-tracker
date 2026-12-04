import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferResponseType } from 'hono/client'
import type { VideoNote, VideoVerdict } from '@/shared/video'
import { api, unwrap } from './api'

// Video analysis of a set (SPEC "Analisi video della serie"): upload after the set, the GPU worker
// answers in a few tens of seconds, the user says whether each observation is right.

export type VideoAnalysis = InferResponseType<(typeof api.video.analyses)[':id']['$get'], 200>

const statusQuery = queryOptions({ queryKey: ['video', 'status'], queryFn: async () => unwrap(await api.video.status.$get()), staleTime: 60 * 60 * 1000 })
/** Whether the server analyses videos at all (VIDEO_ANALYSIS), and the largest file it takes. */
export const useVideoStatus = () => useQuery(statusQuery)

const pending = (a: VideoAnalysis | undefined) => a?.status === 'in_coda' || a?.status === 'in_corso'

/** One analysis; asks again every few seconds while the worker has it. */
export const useVideoAnalysis = (id: number | null) =>
  useQuery({
    queryKey: ['video', 'analysis', id],
    queryFn: async () => unwrap(await api.video.analyses[':id'].$get({ param: { id: String(id) } })),
    enabled: id != null,
    refetchInterval: (q) => (pending(q.state.data) ? 4000 : false),
  })

/** The session's analyses, newest first: the card shows the latest of its exercise. */
export const useSessionVideos = (sessionId: number, enabled: boolean) =>
  useQuery({
    queryKey: ['video', 'session', sessionId],
    queryFn: async () => unwrap(await api.video.sessions[':id'].$get({ param: { id: String(sessionId) } })),
    enabled: enabled && sessionId > 0,
  })

export function useUploadVideo(sessionId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ exerciseId, file }: { exerciseId: number; file: File }) =>
      // A session started offline has a temporary negative id (lib/offline.ts) until it is synced.
      unwrap(await api.video.analyses.$post({ form: { video: file, exerciseId: String(exerciseId), ...(sessionId > 0 && { sessionId: String(sessionId) }) } })),
    onSuccess: (a) => {
      qc.setQueryData(['video', 'analysis', a.id], a)
      return qc.invalidateQueries({ queryKey: ['video', 'session', sessionId] })
    },
  })
}

export function useAnswerVideo(id: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (json: { rep: number; note: VideoNote | null; verdict: VideoVerdict }) =>
      unwrap(await api.video.analyses[':id'].answers.$post({ param: { id: String(id) }, json })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['video', 'analysis', id] }),
  })
}
