import { intl, t } from '@/web/lib/i18n'
import { ask } from '@/web/components/Confirm'
import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { IconArrowUp, IconBack, IconCompose, IconHistory, IconMic, IconPlus, IconStop } from '@/web/components/icons'
import { Sheet } from '@/web/components/Sheet'
import { WAITS, Waiting } from '@/web/components/Waiting'
import { useVisibleViewport } from '@/web/lib/viewport'
import { createSpeaker, listen, stopListening, useVoiceAvailable } from '@/web/lib/voice'
import {
  KIND_LABELS,
  STATUS_LABELS,
  proposalError,
  useAcceptSuggestion,
  useChat,
  useChatAction,
  useClearChat,
  useCoachBusy,
  useCoachStatus,
  useProposals,
  useRetry,
  useSendMessage,
  type ChatAction,
  type ChatMessage,
  type ReviewFacts,
} from '@/web/lib/coach'

export const Route = createFileRoute('/coach/chat')({ component: ChatPage })

// Things the coach can prepare, from the "+" menu. What is typed in the box goes along as the request.
const ACTIONS: { action: ChatAction; label: string; hint: string }[] = (['revisione', 'piano_alimentare', 'scheda'] as const).map((action) => ({
  action,
  ...t.coach.chat.actions[action],
}))

const when = new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// Sized to the visible viewport (lib/viewport.ts): only the composer moves up with the keyboard.
function ChatPage() {
  const router = useRouter()
  const vp = useVisibleViewport()
  const { data } = useChat()
  const status = useCoachStatus()
  const coachBusy = useCoachBusy()
  const send = useSendMessage()
  const act = useChatAction()
  const clear = useClearChat()
  const [text, setText] = useState('')
  const [menu, setMenu] = useState(false)
  const [history, setHistory] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const messages = data ?? []
  // From the drafts themselves (both lists poll while something is running), never from a stale flag.
  const busy = messages.some((m) => m.proposal?.status === 'in_corso') || coachBusy
  const pending = send.isPending || act.isPending
  const ready = !!(status.data?.enabled && status.data.hasTargets)
  const error = send.error ?? act.error
  const voice = useVoiceTurns(send)

  // Keep the newest message in view (also when the keyboard resizes the list).
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' })
  }, [messages.length, pending, vp.height, send.partial.length])

  // Spoken message: what was heard goes out by itself, and the reply is read aloud as it streams in.
  const talk = async () => {
    if (voice.listening) return void stopListening()
    const heard = await voice.listen(setText)
    setText('')
    if (heard && !pending) voice.ask(heard)
  }

  // The box grows with its text, up to about five lines.
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`
  }, [text])

  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    const message = text.trim()
    if (!message || pending) return
    // Empty the box as soon as the message leaves (it shows as a pending bubble); give it back if sending fails.
    setText('')
    voice.silence()
    send.mutate({ message }, { onError: () => setText((cur) => cur || message) })
  }
  const run = (action: ChatAction) => {
    setMenu(false)
    const request = text.trim() || null
    setText('')
    act.mutate({ action, request }, { onError: () => setText((cur) => cur || (request ?? '')) })
  }
  const back = () => (window.history.length > 1 ? router.history.back() : router.navigate({ to: '/' }))

  return (
    <div className="fixed inset-x-0 mx-auto flex max-w-xl flex-col bg-white" style={{ top: vp.top, height: vp.height }}>
      <header className="flex items-center gap-1 border-b border-neutral-100 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <button type="button" className="rounded-full p-2 text-neutral-600" onClick={back} aria-label={t.common.back}>
          <IconBack className="size-6" />
        </button>
        <p className="flex-1 font-display text-2xl font-extrabold uppercase">{t.coach.chat.title}</p>
        <button type="button" className="rounded-full p-2 text-neutral-600" onClick={() => setHistory(true)} aria-label={t.coach.chat.proposals}>
          <IconHistory className="size-6" />
        </button>
        <button
          type="button"
          className="rounded-full p-2 text-neutral-600 disabled:opacity-30"
          disabled={!messages.length}
          onClick={() => ask(t.coach.chat.newChatAsk, { confirmLabel: t.coach.chat.newChat, danger: false }).then((ok) => void (ok && clear.mutate()))}
          aria-label={t.coach.chat.newChat}
        >
          <IconCompose className="size-6" />
        </button>
      </header>

      <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        {status.data && !ready ? (
          <p className="mt-6 text-center text-sm text-neutral-500">
            {!status.data.enabled ? (
              t.coach.chat.disabled
            ) : (
              <>
                {t.coach.chat.needProfileBefore}{' '}
                <Link to="/profilo" className="font-semibold text-accent-700">
                  {t.coach.chat.needProfileLink}
                </Link>{' '}
                {t.coach.chat.needProfileAfter}
              </>
            )}
          </p>
        ) : messages.length === 0 && !pending ? (
          <Welcome onPick={(q) => setText(q)} />
        ) : (
          <ul className="space-y-5">
            {groupReviewDrafts(messages).map((item) =>
              Array.isArray(item) ? (
                <ReviewDraftsCard key={item.map((m) => m.id).join('-')} drafts={item.map((m) => m.proposal)} />
              ) : (
                <Message key={item.id} m={item} />
              ),
            )}
            {send.isPending && (
              <>
                <li className="flex justify-end">
                  <div className="max-w-[85%] rounded-3xl bg-neutral-100 px-4 py-2.5 text-[15px] whitespace-pre-line opacity-70">{send.variables?.message}</div>
                </li>
                <li>
                  {/* The reply as it streams in; three dots only until the first words arrive (well under a second). */}
                  {streaming(send.partial) ? (
                    <p className="text-[15px] leading-relaxed whitespace-pre-line text-neutral-800">{streaming(send.partial)}</p>
                  ) : (
                    <span className="flex gap-1 py-2" role="status" aria-label={t.coach.chat.typing}>
                      {[0, 150, 300].map((d) => (
                        <span key={d} className="size-2 animate-pulse rounded-full bg-neutral-400" style={{ animationDelay: `${d}ms` }} />
                      ))}
                    </span>
                  )}
                </li>
              </>
            )}
          </ul>
        )}
      </div>

      <div className="px-3 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {error && <p className="px-2 pb-2 text-sm text-red-600">{error.message}</p>}
        {voice.denied && <p className="px-2 pb-2 text-sm text-red-600">{t.coach.chat.voiceDenied}</p>}
        {voice.speaking && (
          <div className="flex justify-center pb-2">
            <button
              type="button"
              onClick={voice.silence}
              className="flex items-center gap-2 rounded-full bg-neutral-100 px-4 py-1.5 text-xs font-bold uppercase"
            >
              <span className="size-2 animate-pulse rounded-full bg-accent-600" aria-hidden />
              {t.coach.chat.stopSpeaking}
            </button>
          </div>
        )}
        {busy && <p className="px-2 pb-2 text-xs text-neutral-500">{t.coach.chat.busy}</p>}
        <form onSubmit={submit} className="flex items-end gap-2 rounded-[1.75rem] border border-neutral-200 bg-neutral-50 p-1.5">
          <button
            type="button"
            disabled={!ready || busy || pending}
            onClick={() => setMenu(true)}
            aria-label={t.coach.chat.actionsLabel}
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-neutral-600 disabled:opacity-30"
          >
            <IconPlus className="size-6" />
          </button>
          <textarea
            ref={box}
            rows={1}
            value={text}
            placeholder={voice.listening ? t.coach.chat.listening : t.coach.chat.placeholder}
            readOnly={voice.listening}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) {
                e.preventDefault()
                submit()
              }
            }}
            // 16px text: smaller fonts make iOS zoom the page on focus.
            className="max-h-[8.25rem] min-w-0 flex-1 resize-none bg-transparent py-1.5 text-base leading-6 text-neutral-900 outline-none placeholder:text-neutral-400"
          />
          {voice.available && (voice.listening || !text.trim()) ? (
            <button
              type="button"
              disabled={!ready || pending}
              onClick={() => void talk()}
              aria-label={voice.listening ? t.coach.chat.stopListening : t.coach.chat.talk}
              className={`flex size-9 shrink-0 items-center justify-center rounded-full text-white transition disabled:bg-neutral-200 disabled:text-neutral-400 ${voice.listening ? 'animate-pulse bg-red-600' : 'bg-accent-600'}`}
            >
              {voice.listening ? <IconStop className="size-5" /> : <IconMic className="size-5" />}
            </button>
          ) : (
            <button
              type="submit"
              disabled={!ready || pending || !text.trim()}
              aria-label={t.coach.chat.send}
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-600 text-white transition disabled:bg-neutral-200 disabled:text-neutral-400"
            >
              <IconArrowUp className="size-5" />
            </button>
          )}
        </form>
      </div>

      {menu && (
        <Sheet title={t.coach.chat.askTitle} onClose={() => setMenu(false)}>
          {text.trim() && <p className="text-xs">{t.coach.chat.asRequest(text.trim())}</p>}
          <ul className="space-y-2">
            {ACTIONS.map((a) => (
              <li key={a.action}>
                <button type="button" onClick={() => run(a.action)} className="w-full rounded-2xl bg-neutral-100 px-4 py-3 text-left">
                  <p className="font-semibold text-neutral-900">{a.label}</p>
                  <p className="text-xs text-neutral-500">{a.hint}</p>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
      {history && <ProposalsSheet onClose={() => setHistory(false)} />}
    </div>
  )
}

// The voice side of the chat (iOS app only): listening, and reading the coach's spoken replies aloud.
function useVoiceTurns(send: ReturnType<typeof useSendMessage>) {
  const available = useVoiceAvailable()
  const [listening, setListening] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [denied, setDenied] = useState(false)
  const speaker = useRef<ReturnType<typeof createSpeaker> | null>(null)

  const silence = () => {
    speaker.current?.stop()
    speaker.current = null
  }

  // Each new piece of a spoken reply: complete sentences are queued on the synthesizer right away.
  useEffect(() => {
    if (send.isPending) speaker.current?.feed(streaming(send.partial))
  }, [send.partial, send.isPending])

  // Leaving the chat stops the microphone and the voice.
  useEffect(
    () => () => {
      void stopListening()
      speaker.current?.stop()
    },
    [],
  )

  return {
    available,
    listening,
    speaking,
    denied,
    silence,
    async listen(onPartial: (text: string) => void) {
      silence()
      setDenied(false)
      setListening(true)
      try {
        return await listen(onPartial)
      } catch (e) {
        // Permission refused (any other failure just leaves the box as it was).
        setDenied((e as { code?: string }).code === 'denied')
        return ''
      } finally {
        setListening(false)
      }
    },
    ask(message: string) {
      silence()
      const s = createSpeaker(() => {
        if (speaker.current === s) speaker.current = null
        setSpeaking(false)
      })
      speaker.current = s
      setSpeaking(true)
      send.mutate({ message, voice: true }, { onSuccess: (reply) => s.end(streaming(reply)), onError: () => s.stop() })
    },
  }
}

function Welcome({ onPick }: { onPick: (q: string) => void }) {
  return (
    <div className="flex h-full flex-col justify-end gap-4 pb-2">
      <div className="space-y-1">
        <p className="font-display text-4xl leading-none font-extrabold uppercase">{t.coach.chat.hello}</p>
        <p className="text-[15px] text-neutral-600">
          {t.coach.chat.introBefore} <b>+</b> {t.coach.chat.introAfter}
        </p>
        {/* Visible where the advice is given, not only in the notice. */}
        <p className="text-xs text-neutral-500">{t.coach.chat.disclaimer}</p>
      </div>
      <div className="space-y-2">
        {t.coach.chat.examples.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => onPick(q)}
            className="block w-full rounded-2xl border border-neutral-200 px-4 py-3 text-left text-sm text-neutral-700"
          >
            {q}
          </button>
        ))}
      </div>
    </div>
  )
}

// The reply while it is written: without the "AZIONE: {...}" line the server turns into a card (also while
// only its first letters have arrived) and without Markdown emphasis.
function streaming(text: string) {
  return text
    .replace(/\n?\s*AZIONE:[\s\S]*$/, '')
    .replace(/\n\s*A(Z(I(O(N(E)?)?)?)?)?$/, '')
    .replace(/\*\*/g, '')
    .trim()
}

function Message({ m }: { m: ChatMessage }) {
  if (m.role === 'user')
    return (
      <li className="flex justify-end">
        <div
          className={
            m.kind === 'action'
              ? 'max-w-[85%] rounded-3xl border border-accent-600 px-4 py-2.5 text-sm font-semibold text-accent-700'
              : 'max-w-[85%] rounded-3xl bg-neutral-100 px-4 py-2.5 text-[15px] whitespace-pre-line'
          }
        >
          {m.content}
        </div>
      </li>
    )
  if (m.kind === 'review') return <ReviewCard facts={m.data as ReviewFacts} />
  if (m.kind === 'proposal' && m.proposal) return <ProposalCard p={m.proposal} />
  if (m.kind === 'suggestion') return <SuggestionCard m={m} />
  // The coach's answers: plain text across the page, no bubble.
  return (
    <li className="space-y-2 text-[15px] leading-relaxed whitespace-pre-line text-neutral-800">
      {m.content.replace(/\*\*(.+?)\*\*/g, '$1')}
      {/* Older messages linked their draft directly. */}
      {m.proposal && (
        <Link to="/coach/$id" params={{ id: String(m.proposal.id) }} className="block font-medium text-accent-700">
          {t.coach.chat.draftLink}
        </Link>
      )}
    </li>
  )
}

// Under a failed draft: why, and "Riprova" (same request again; the card then follows the new draft).
function RetryLine({ id, error }: { id: number; error: string | null }) {
  const retry = useRetry()
  return (
    <div className="flex items-start justify-between gap-3 px-4 pt-1">
      <p className="min-w-0 text-xs text-red-600">{retry.error?.message ?? proposalError(error) ?? t.coach.somethingWrong}</p>
      <button
        type="button"
        disabled={retry.isPending}
        onClick={() => retry.mutate(id)}
        className="shrink-0 rounded-full bg-neutral-100 px-3 py-1 text-xs font-bold uppercase"
      >
        {retry.isPending ? '…' : t.common.retry}
      </button>
    </div>
  )
}

// A change the coach offered: nothing starts until "Prepara la bozza" (then the row becomes the draft's card).
function SuggestionCard({ m }: { m: ChatMessage }) {
  const accept = useAcceptSuggestion()
  const busy = useCoachBusy()
  const s = m.data as { kind: keyof typeof KIND_LABELS; request: string }
  return (
    <li className="space-y-3 rounded-2xl bg-neutral-50 px-4 py-3 text-sm ring-1 ring-neutral-200">
      <p>
        <span className="font-semibold">{KIND_LABELS[s.kind]}</span>
        <span className="text-neutral-600"> · {s.request}</span>
      </p>
      {accept.error && <p className="text-xs text-red-600">{accept.error.message}</p>}
      <button
        type="button"
        disabled={accept.isPending || busy}
        onClick={() => accept.mutate(m.id)}
        className="rounded-full bg-accent-600 px-4 py-2 text-xs font-bold text-white uppercase disabled:bg-neutral-200 disabled:text-neutral-400"
      >
        {accept.isPending ? '…' : t.coach.chat.prepare}
      </button>
    </li>
  )
}

// The drafts a weekly review starts (plan and program, one card each in the data) shown as one card.
type DraftMessage = ChatMessage & { proposal: NonNullable<ChatMessage['proposal']> }
const isReviewDraft = (m: ChatMessage): m is DraftMessage => m.kind === 'proposal' && m.proposal?.origin === 'revisione'

function groupReviewDrafts(messages: ChatMessage[]) {
  const items: (ChatMessage | DraftMessage[])[] = []
  for (const m of messages) {
    const last = items.at(-1)
    if (!isReviewDraft(m)) items.push(m)
    else if (Array.isArray(last)) last.push(m)
    else items.push([m])
  }
  return items
}

function DraftRow({ p }: { p: NonNullable<ChatMessage['proposal']> }) {
  return (
    <Link to="/coach/$id" params={{ id: String(p.id) }} className="flex items-center justify-between gap-3 px-4 py-3">
      <span className="font-semibold">{KIND_LABELS[p.kind]}</span>
      <DraftStatus status={p.status} />
    </Link>
  )
}

function DraftStatus({ status }: { status: NonNullable<ChatMessage['proposal']>['status'] }) {
  return (
    <span
      className={
        status === 'bozza'
          ? 'shrink-0 font-semibold text-accent-700'
          : status === 'errore'
            ? 'shrink-0 text-red-600'
            : status === 'in_corso'
              ? 'shrink-0 animate-pulse text-neutral-500'
              : 'shrink-0 text-neutral-500'
      }
    >
      {status === 'bozza' ? t.coach.chat.toApprove : STATUS_LABELS[status]}
    </span>
  )
}

// One card for the review: a row per draft, one wait (and one "Lo sapevi?") while any is still running.
function ReviewDraftsCard({ drafts }: { drafts: NonNullable<ChatMessage['proposal']>[] }) {
  const running = drafts.filter((p) => p.status === 'in_corso')
  const first = running[0]
  return (
    <li>
      <div className="divide-y divide-neutral-200 rounded-2xl bg-neutral-50 text-sm ring-1 ring-neutral-200">
        {drafts.map((p) => (
          <div key={p.id}>
            <DraftRow p={p} />
            {p.status === 'errore' && (
              <div className="pb-3">
                <RetryLine id={p.id} error={p.error} />
              </div>
            )}
          </div>
        ))}
      </div>
      {first && (
        <div className="mt-2">
          <Waiting {...(running.length > 1 ? WAITS.revisione : WAITS[first.kind])} startedAt={first.createdAt} compact />
        </div>
      )}
    </li>
  )
}

// A draft followed from "in preparazione" to "da approvare".
function ProposalCard({ p }: { p: NonNullable<ChatMessage['proposal']> }) {
  return (
    <li>
      <Link
        to="/coach/$id"
        params={{ id: String(p.id) }}
        className="flex items-center justify-between gap-3 rounded-2xl bg-neutral-50 px-4 py-3 text-sm ring-1 ring-neutral-200"
      >
        <span className="font-semibold">
          {KIND_LABELS[p.kind]}
          {p.origin === 'revisione' && <span className="font-normal text-neutral-500"> · {t.coach.review}</span>}
        </span>
        <DraftStatus status={p.status} />
      </Link>
      {p.status === 'in_corso' && (
        <div className="mt-2">
          <Waiting {...WAITS[p.kind]} startedAt={p.createdAt} compact />
        </div>
      )}
      {p.status === 'errore' && <RetryLine id={p.id} error={p.error} />}
    </li>
  )
}

// The numbers the app computed for the weekly review.
function ReviewCard({ facts: f }: { facts: ReviewFacts }) {
  const w = f.lastWeek
  const kg = (n: number) => `${n > 0 ? '+' : ''}${n.toLocaleString(intl)}`
  return (
    <li className="space-y-3 rounded-2xl bg-neutral-50 p-4 text-sm">
      <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{t.coach.chat.weekNumbers}</p>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-neutral-100 p-2.5">
          <p className="font-display text-2xl leading-none font-extrabold">{f.weeklyChangeKg === null ? '—' : `${kg(f.weeklyChangeKg)} kg`}</p>
          <p className="mt-1 text-[11px] text-neutral-500">
            {t.coach.chat.weightPerWeek}
            {f.expectedWeeklyChangeKg !== null ? t.coach.chat.expected(kg(f.expectedWeeklyChangeKg)) : ''}
          </p>
        </div>
        <div className="rounded-xl bg-neutral-100 p-2.5">
          <p className="font-display text-2xl leading-none font-extrabold">{w.avgKcal === null ? '—' : Math.round(w.avgKcal)}</p>
          <p className="mt-1 text-[11px] text-neutral-500">{t.coach.chat.avgKcal(w.loggedDays)}</p>
        </div>
        <div className="rounded-xl bg-neutral-100 p-2.5">
          <p className="font-display text-2xl leading-none font-extrabold">
            {w.sessions}
            {f.plannedSessions !== null ? `/${f.plannedSessions}` : ''}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500">
            {t.coach.chat.sessions}
            {w.km ? ` · ${w.km.toLocaleString(intl)} km` : ''}
          </p>
        </div>
      </div>
      {f.observedTdee !== null && <p className="text-xs text-neutral-500">{t.coach.chat.observedTdee(f.observedTdee)}</p>}
      <ul className="space-y-1">
        {f.notes.map((n) => (
          <li key={n}>• {n}</li>
        ))}
      </ul>
    </li>
  )
}

// Every draft, newest first, without leaving the chat.
function ProposalsSheet({ onClose }: { onClose: () => void }) {
  const { data } = useProposals()
  return (
    <Sheet title={t.coach.chat.proposals} onClose={onClose}>
      {!data?.length ? (
        <p>{t.coach.chat.noProposals}</p>
      ) : (
        <ul className="divide-y divide-neutral-200">
          {data.map((p) => (
            <li key={p.id}>
              <Link to="/coach/$id" params={{ id: String(p.id) }} className="flex items-baseline justify-between gap-2 py-2.5">
                <span className="min-w-0">
                  <b className="font-medium text-neutral-900">{KIND_LABELS[p.kind]}</b>
                  {p.origin === 'revisione' && <span> · {t.coach.review}</span>}
                  <span className="block truncate text-xs text-neutral-400">
                    {when.format(new Date(p.createdAt))}
                    {p.request ? ` · ${p.request}` : ''}
                  </span>
                </span>
                <span
                  className={p.status === 'bozza' ? 'shrink-0 font-semibold text-accent-700' : p.status === 'errore' ? 'shrink-0 text-red-600' : 'shrink-0'}
                >
                  {STATUS_LABELS[p.status]}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}
