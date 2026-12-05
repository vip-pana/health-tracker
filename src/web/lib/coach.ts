import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferResponseType } from 'hono/client'
import { api, unwrap } from './api'
import { t } from './i18n'
import type { TargetChange } from '@/shared/session-view'
import type { MealSlot } from '@/shared/nutrition'
import type { MealEstimate } from './diary'

const c = api.coach

export type ProposalRow = InferResponseType<typeof c.proposals.$get, 200>[number]
export type Proposal = InferResponseType<(typeof c.proposals)[':id']['$get'], 200>
export type ProposalKind = ProposalRow['kind']

// The server's validated drafts (type-only import: nothing from the server is bundled).
export type { NutritionDraft } from '@/server/coach/nutrition'
export type { TrainingDraft } from '@/server/coach/training'
export type { ImportDraft } from '@/server/coach/import'
export type { ChatMeal, ChatConfirm } from '@/server/coach/chat'
import type { ConfirmAction } from '@/server/coach/actions'

export const KIND_LABELS: Record<ProposalKind, string> = t.coach.kinds
export const STATUS_LABELS: Record<ProposalRow['status'], string> = t.coach.status

// Why a draft failed: the server's message, or the code of a draft that never came back.
export const proposalError = (error: string | null) => (error === 'expired' ? t.coach.expired : error)

const id = (n: number) => ({ param: { id: String(n) } })

export const useCoachStatus = () => useQuery({ queryKey: ['coach', 'status'], queryFn: async () => unwrap(await c.status.$get()) })

// Poll while something is being generated.
export const useProposals = () =>
  useQuery({
    queryKey: ['coach', 'proposals'],
    queryFn: async () => unwrap(await c.proposals.$get()),
    refetchInterval: (q) => (q.state.data?.some((p) => p.status === 'in_corso') ? 3000 : false),
  })

export const useProposal = (proposalId: number) =>
  useQuery({
    queryKey: ['coach', 'proposal', proposalId],
    queryFn: async () => unwrap(await c.proposals[':id'].$get(id(proposalId))),
    refetchInterval: (q) => (q.state.data?.status === 'in_corso' ? 3000 : false),
  })

function useCoachMutation<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all(['coach', 'plans', 'training', 'day'].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

export const useRequestProposal = () =>
  useCoachMutation(async (json: { kind: ProposalKind; request?: string | null }) => unwrap(await c.proposals.$post({ json })))

// The trainer's program read from a PDF: a draft to check (coach/import.ts on the server).
export const useImportProgram = () => useCoachMutation(async (json: { text: string; note?: string | null }) => unwrap(await c.import.$post({ json })))
export const useImportPlan = () => useCoachMutation(async (json: { text: string; note?: string | null }) => unwrap(await c.import.plan.$post({ json })))

// Photos of the program (or a scanned PDF's pages) read into text, to check before the import.
// Nothing to refresh afterwards: a plain mutation.
export const useReadImport = (kind: 'program' | 'plan' = 'program') =>
  useMutation({ mutationFn: async (images: string[]) => unwrap(await c.import.read.$post({ json: { images, kind } })) })

// "No, it's not right": a corrected draft from what the person says.
export const useCorrectImport = () =>
  useCoachMutation(async ({ proposalId, message }: { proposalId: number; message: string }) =>
    unwrap(await c.proposals[':id'].correct.$post({ ...id(proposalId), json: { message } })),
  )

// `dietitianTarget`: an imported meal plan also brings the nutritionist's daily kcal as the target.
export const useApprove = () =>
  useCoachMutation(async (v: number | { id: number; dietitianTarget: boolean }) => {
    const [proposalId, dietitian] = typeof v === 'number' ? [v, false] : [v.id, v.dietitianTarget]
    return unwrap(await c.proposals[':id'].approve.$post({ ...id(proposalId), query: dietitian ? { target: 'dietitian' } : {} }))
  })

export const useRetry = () => useCoachMutation(async (proposalId: number) => unwrap(await c.proposals[':id'].retry.$post(id(proposalId))))

export const useDiscard = () => useCoachMutation(async (proposalId: number) => unwrap(await c.proposals[':id'].discard.$post(id(proposalId))))

export type ReviewFacts = InferResponseType<typeof c.review.$get, 200>
export type ChatMessage = InferResponseType<typeof c.chat.$get, 200>[number]

// One conversation (none yet: a new chat, empty until its first message).
// Polls while a draft started from the chat is still being prepared, so its card updates by itself.
export const useChat = (chatId: number | undefined) =>
  useQuery({
    queryKey: ['coach', 'chat', chatId],
    queryFn: async () => (chatId ? unwrap(await c.chat.$get({ query: { chat: String(chatId) } })) : []),
    refetchInterval: (q) => (q.state.data?.some((m) => m.proposal?.status === 'in_corso') ? 3000 : false),
  })

// The old conversations, newest first.
export const useChats = (enabled = true) => useQuery({ queryKey: ['coach', 'chats'], queryFn: async () => unwrap(await c.chats.$get()), enabled })

export const useRenameChat = () =>
  useCoachMutation(async ({ chatId, title }: { chatId: number; title: string }) => unwrap(await c.chats[':id'].$patch({ ...id(chatId), json: { title } })))

export const useDeleteChat = () => useCoachMutation(async (chatId: number) => unwrap(await c.chats[':id'].$delete(id(chatId))))

export type ChatAction = 'revisione' | 'piano_alimentare' | 'scheda'

// Without `chatId` the action starts a new conversation: `onChat` gets its id.
export const useChatAction = (chatId: number | undefined, onChat: (id: number) => void) =>
  useCoachMutation(async (json: { action: ChatAction; request?: string | null }) => {
    const messages = await unwrap(await c.chat.action.$post({ json: { ...json, ...(chatId ? { chatId } : {}) } }))
    const started = messages[0]?.chatId
    if (!chatId && started) onChat(started)
    return messages
  })

/**
 * A typed message. The reply streams in (`partial` grows as the coach writes); when it is done the chat
 * is reloaded, with the saved answer and any card the coach offered.
 */
// `programId`: the chat was opened from that program's "Chiedi al coach": a program change the coach offers edits it.
// Without `chatId` the message starts a new conversation: `onChat` gets its id once the reply is done.
export const useSendMessage = (opts: { chatId?: number; programId?: number; onChat: (id: number) => void }) =>
  useStreamingReply(
    (json: { message: string; voice?: boolean }) =>
      c.chat.$post({ json: { ...json, ...(opts.programId ? { programId: opts.programId } : {}), ...(opts.chatId ? { chatId: opts.chatId } : {}) } }),
    opts.onChat,
  )

// `voice`: the message was spoken, the reply will be read aloud (shorter). Resolves with the streamed reply.
type Streamed = { ok: boolean; status: number; body: ReadableStream<Uint8Array> | null; json(): Promise<unknown> }
// `onChat`: the id of the conversation the message started, given at the end (also when the reply failed: the
// message is saved), so the chat does not reload it while the reply is still showing as it streams.
function useStreamingReply<V>(post: (v: V) => Promise<Streamed>, onChat?: (id: number) => void) {
  const [partial, setPartial] = useState('')
  const mutation = useCoachMutation(async (v: V) => {
    setPartial('')
    const res = await post(v)
    if (!res.ok || !res.body) await unwrap(res)
    let failed: string | null = null
    let reply = ''
    let started: number | null = null
    try {
      await readEvents(res.body!, (event, data) => {
        if (event === 'delta') {
          const piece = JSON.parse(data) as string
          reply += piece
          setPartial((p) => p + piece)
        } else if (event === 'chat') started = (JSON.parse(data) as { id: number }).id
        else if (event === 'error') failed = (JSON.parse(data) as { error: string }).error
      })
    } finally {
      if (started !== null) onChat?.(started)
    }
    if (failed) throw new Error(failed)
    return reply
  })
  return { ...mutation, partial }
}

// Server-sent events from a fetch body: blocks of "event: x" and "data: y" lines separated by a blank line.
async function readEvents(body: ReadableStream<Uint8Array>, onEvent: (event: string, data: string) => void) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const blocks = buffer.split('\n\n')
    buffer = blocks.pop() ?? ''
    for (const block of blocks) {
      let event = 'message'
      const data: string[] = []
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        else if (line.startsWith('data:')) data.push(line.slice(5).trimStart())
      }
      if (data.length) onEvent(event, data.join('\n'))
    }
  }
}

// "Prepara" on a change the coach offered: starts the draft.
export const useAcceptSuggestion = () => useCoachMutation(async (messageId: number) => unwrap(await c.chat[':id'].accept.$post(id(messageId))))

// "Aggiungi" on a chat meal card: the server logs the checked lines and marks the card added, in one step.
export const useLogMeal = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ messageId, json }: { messageId: number; json: { slot: MealSlot; items: MealEstimate['items'] } }) =>
      unwrap(await c.chat[':id']['log-meal'].$post({ ...id(messageId), json })),
    onSuccess: () => Promise.all(['coach', 'day', 'history', 'progress'].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

// A card the coach offered (profile note, weigh-in, activity, report), confirmed as the user left it. The profile may change.
export const useConfirmCard = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ messageId, json }: { messageId: number; json: ConfirmAction }) =>
      unwrap(await c.chat[':id'].confirm.$post({ ...id(messageId), json })),
    onSuccess: () => Promise.all(['coach', 'profile'].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

// True while the coach is preparing something: new requests wait (the server refuses them anyway).
export const useCoachBusy = () => useProposals().data?.some((p) => p.status === 'in_corso') ?? false

// --- the coach during a workout: one thread per session (questions on the exercise, swaps for today)
export type SessionMessage = InferResponseType<(typeof c.session)[':id']['$get'], 200>[number]
// A change for today: another exercise and/or today's target (`shown`: the whole prescription, for the card).
type Prescription = TargetChange & { exercise: { kind: string; timed: boolean; sided: boolean } }
export type SessionSwaps = { swaps: { slot: number; to: number; from: string; toName: string; shown?: Prescription }[]; applied: boolean }

export const useSessionChat = (sessionId: number, enabled = true) =>
  useQuery({ queryKey: ['coach', 'session', sessionId], queryFn: async () => unwrap(await c.session[':id'].$get(id(sessionId))), enabled })

// `exerciseId`: the exercise on screen, what "this exercise" means.
export const useSendSessionMessage = (sessionId: number) =>
  useStreamingReply((json: { message: string; exerciseId?: number | null; voice?: boolean }) => c.session[':id'].$post({ ...id(sessionId), json }))

export const useApplySwaps = (sessionId: number) =>
  useCoachMutation(async (messageId: number) =>
    unwrap(await c.session[':id'].apply[':messageId'].$post({ param: { id: String(sessionId), messageId: String(messageId) } })),
  )
