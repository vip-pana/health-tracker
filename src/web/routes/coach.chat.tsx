import { intl, t } from '@/web/lib/i18n'
import { ask } from '@/web/components/Confirm'
import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { IconArrowUp, IconBack, IconCompose, IconChevronDown, IconHistory, IconMic, IconPencil, IconPlus, IconStop, IconTrash } from '@/web/components/icons'
import { Sheet } from '@/web/components/Sheet'
import { ActionMenu, Button, Field, Input, Loading, PillSelect, TextArea } from '@/web/components/ui'
import { EstimatedLines, type Line } from '@/web/components/DescribeMeal'
import { formatDay, useAddEntries, useSaveWeight } from '@/web/lib/diary'
import { useLogActivity } from '@/web/lib/training'
import { parseDecimal } from '@/web/lib/num'
import { activityOf } from '@/shared/training'
import { FEEDBACK_MAX, FEEDBACK_TYPES } from '@/shared/feedback'
import { MEAL_SLOTS, type MealSlot } from '@/shared/nutrition'
import { WAITS, Waiting, waitFor } from '@/web/components/Waiting'
import { useVisibleViewport } from '@/web/lib/viewport'
import { stopListening } from '@/web/lib/voice'
import { streaming, useVoiceTurns } from '@/web/lib/voice-turns'
import {
  KIND_LABELS,
  STATUS_LABELS,
  proposalError,
  useAcceptSuggestion,
  useMealLogged,
  useConfirmCard,
  useChat,
  useChatAction,
  useChats,
  useDeleteChat,
  useRenameChat,
  useCoachBusy,
  useCoachStatus,
  useProposals,
  useRetry,
  useSendMessage,
  type ChatAction,
  type ChatMeal,
  type ChatConfirm,
  type ChatMessage,
  type ProposalRow,
  type ReviewFacts,
} from '@/web/lib/coach'

// `testo`: a message written for the user by the page that opened the chat (e.g. Schede → "Chiedi al
// coach"): it waits in the box, to change or send. `scheda`: the chat was opened from that program to
// change it (its "Chiedi al coach"), so a program change the coach offers edits it instead of making a new one.
// `chat`: the conversation shown. Without it the page is a new chat (what the bubble opens), which gets its id
// with its first message.
type ChatSearch = { testo?: string; scheda?: number; chat?: number }
export const Route = createFileRoute('/coach/chat')({
  validateSearch: (q: Record<string, unknown>): ChatSearch => ({
    ...(Number.isInteger(Number(q.chat)) && Number(q.chat) > 0 ? { chat: Number(q.chat) } : {}),
    ...(typeof q.testo === 'string' && q.testo.trim() ? { testo: q.testo.slice(0, 1000) } : {}),
    ...(Number.isInteger(Number(q.scheda)) && Number(q.scheda) > 0 ? { scheda: Number(q.scheda) } : {}),
  }),
  component: ChatPage,
})

// Things the coach can prepare, from the "+" menu. What is typed in the box goes along as the request.
const ACTIONS: { action: ChatAction; label: string; hint: string }[] = (['revisione', 'piano_alimentare', 'scheda'] as const).map((action) => ({
  action,
  ...t.coach.chat.actions[action],
}))

// Sized to the visible viewport (lib/viewport.ts): only the composer moves up with the keyboard.
function ChatPage() {
  const router = useRouter()
  const vp = useVisibleViewport()
  const { testo, scheda, chat } = Route.useSearch()
  const { data } = useChat(chat)
  const status = useCoachStatus()
  const coachBusy = useCoachBusy()
  // The first message or action of a new chat gives it its id: kept in the address (Indietro from a draft comes back to it).
  const show = (id: number | undefined) =>
    void router.navigate({ to: '/coach/chat', search: id ? { chat: id, ...(scheda ? { scheda } : {}) } : {}, replace: true })
  const send = useSendMessage({ chatId: chat, programId: scheda, onChat: show })
  const act = useChatAction(chat, show)
  const [text, setText] = useState(testo ?? '')
  const [menu, setMenu] = useState(false)
  const [chats, setChats] = useState(false)
  const remove = useDeleteChat()
  const [renaming, setRenaming] = useState(false)
  const chatList = useChats()
  const title = chatList.data?.find((c) => c.id === chat)?.title
  // The bin deletes the open chat (its drafts stay, under "Altre proposte"). Leave it first: a new chat, instead
  // of reloading a deleted one.
  const deleteChat = async (id: number) => {
    const name = chatList.data?.find((c) => c.id === id)?.title ?? t.coach.chat.thisChat
    if (!(await ask(t.coach.chat.deleteChatAsk(name), { message: t.coach.chat.deleteChatDetail, confirmLabel: t.coach.chat.deleteChat }))) return
    setText('')
    show(undefined)
    remove.mutate(id)
  }
  const list = useRef<HTMLDivElement>(null)
  const [top, topHeight] = useHeight<HTMLElement>()
  const [bottom, bottomHeight] = useHeight<HTMLDivElement>()
  const box = useRef<HTMLTextAreaElement>(null)
  const messages = data ?? []
  // From the drafts themselves (both lists poll while something is running), never from a stale flag.
  const busy = messages.some((m) => m.proposal?.status === 'in_corso') || coachBusy
  const pending = send.isPending || act.isPending
  const ready = !!(status.data?.enabled && status.data.hasTargets)
  const error = send.error ?? act.error
  const voice = useVoiceTurns(send)

  // A prefilled message: ready to send, caret at its end. It stays in the address (replacing the entry
  // while the link's navigation is still settling replaced the page before it, and Indietro skipped it).
  useEffect(() => {
    if (!testo) return
    const el = box.current
    el?.focus()
    el?.setSelectionRange(el.value.length, el.value.length)
  }, [testo])

  // Keep the newest message in view (also when the keyboard resizes the list), unless the person has scrolled up to
  // read: then a ↓ takes them back. Sending something always goes back to the bottom.
  const [atBottom, setAtBottom] = useState(true)
  const follow = useRef(true)
  const toBottom = (behavior: ScrollBehavior = 'smooth') => list.current?.scrollTo({ top: list.current.scrollHeight, behavior })
  const onScroll = () => {
    const el = list.current
    if (!el) return
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    follow.current = near
    setAtBottom(near)
  }
  useEffect(() => {
    if (pending) follow.current = true
  }, [pending])
  useEffect(() => {
    if (follow.current) toBottom()
  }, [messages.length, pending, vp.height, send.partial.length, bottomHeight])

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
    // The app's glass chrome, as on the other pages: an opaque header with the area's halo and glass pills, the
    // composer a floating glass pill the conversation scrolls under; the messages stay solid. Their heights pad the list, so the first and last messages are not hidden.
    <div className="fixed inset-x-0 mx-auto max-w-xl bg-white area-glow" style={{ top: vp.top, height: vp.height }}>
      <header ref={top} className="absolute inset-x-0 top-0 z-10 flex items-center gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        {/* The opaque backdrop on its own layer: a mask on the header itself would also cut off the ⋯ menu below it. */}
        <div aria-hidden className="absolute inset-0 -z-10 bg-white area-glow [mask-image:linear-gradient(to_bottom,#000_calc(100%-0.75rem),transparent)]" />
        <button
          type="button"
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-neutral-700 glass"
          onClick={back}
          aria-label={t.common.back}
        >
          <IconBack className="size-6" />
        </button>
        {/* Which chat this is (its name: the first question, or the one given with Rinomina); a tap opens the previous chats. */}
        <button
          type="button"
          onClick={() => setChats(true)}
          aria-label={t.coach.chat.chats}
          className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-full px-4 py-1 text-left glass active:opacity-80"
        >
          <span className="font-display text-xl leading-none font-extrabold uppercase">{t.coach.chat.title}</span>
          {title && (
            <span className="flex min-w-0 items-center gap-1 text-xs text-neutral-500">
              <span className="truncate">{title}</span>
              <IconChevronDown className="size-3 shrink-0" />
            </span>
          )}
        </button>
        <div className="flex shrink-0 items-center gap-1 rounded-full glass">
          {/* Nothing is lost: the conversation stays in the previous chats. */}
          <button
            type="button"
            className="flex size-11 items-center justify-center rounded-full text-neutral-700 transition active:bg-neutral-100 disabled:opacity-30"
            disabled={!chat || pending}
            onClick={() => {
              setText('')
              show(undefined)
            }}
            aria-label={t.coach.chat.newChat}
          >
            <IconCompose className="size-5" />
          </button>
          {/* Everything else about chats: the previous ones, and renaming or deleting the open one. */}
          <ActionMenu
            label={t.coach.chat.chatOptions}
            triggerClassName="flex size-11 items-center justify-center rounded-full text-neutral-700 transition active:bg-neutral-100"
            items={[
              { label: t.coach.chat.chats, icon: <IconHistory />, onSelect: () => setChats(true) },
              ...(chat
                ? [
                    { label: t.coach.chat.renameChat, icon: <IconPencil />, onSelect: () => setRenaming(true) },
                    { label: t.coach.chat.deleteChat, icon: <IconTrash />, danger: true, onSelect: () => void deleteChat(chat) },
                  ]
                : []),
            ]}
          />
        </div>
      </header>

      <div
        ref={list}
        onScroll={onScroll}
        className="absolute inset-0 overflow-y-auto overscroll-contain px-4"
        style={{ paddingTop: topHeight + 8, paddingBottom: bottomHeight + 8 }}
      >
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
        ) : !chat && !pending ? (
          <Welcome onPick={(q) => setText(q)} />
        ) : (
          <ul role="log" aria-live="polite" aria-busy={pending} className="space-y-5">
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
                <li aria-hidden={!!streaming(send.partial)}>
                  {/* The reply as it streams in (hidden from screen readers until it is saved, so it is read once); three dots only until the first words arrive (well under a second). */}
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

      {!atBottom && (
        <button
          type="button"
          onClick={() => toBottom()}
          aria-label={t.coach.chat.jumpToLatest}
          className="absolute right-4 z-10 flex size-11 items-center justify-center rounded-full text-neutral-900 glass active:opacity-80"
          style={{ bottom: bottomHeight + 8 }}
        >
          <IconChevronDown className="size-5" />
        </button>
      )}

      <div
        ref={bottom}
        className="pointer-events-none absolute inset-x-0 bottom-0 z-10 px-3 pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] [&>*]:pointer-events-auto"
      >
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
        <form onSubmit={submit} className="flex items-end gap-2 rounded-[1.75rem] p-1 glass">
          <button
            type="button"
            disabled={!ready || busy || pending}
            onClick={() => setMenu(true)}
            aria-label={t.coach.chat.actionsLabel}
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-neutral-600 transition active:bg-neutral-100 disabled:opacity-30"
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
              if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || 'ontouchstart' in window) return
              e.preventDefault()
              // Enter that confirms a word of a Chinese, Japanese or Korean keyboard is not a send.
              if (e.nativeEvent.isComposing || e.keyCode === 229 || e.repeat) return
              submit()
            }}
            // 16px text: smaller fonts make iOS zoom the page on focus.
            className="max-h-[8.25rem] min-w-0 flex-1 resize-none bg-transparent py-2.5 text-base leading-6 text-neutral-900 outline-none placeholder:text-neutral-400"
          />
          {voice.available && (voice.listening || !text.trim()) ? (
            <button
              type="button"
              disabled={!ready || pending}
              onClick={() => void talk()}
              aria-label={voice.listening ? t.coach.chat.stopListening : t.coach.chat.talk}
              className={`flex size-11 shrink-0 items-center justify-center rounded-full text-white transition disabled:bg-neutral-200 disabled:text-neutral-400 ${voice.listening ? 'animate-pulse bg-red-600' : 'bg-accent-600'}`}
            >
              {voice.listening ? <IconStop className="size-5" /> : <IconMic className="size-5" />}
            </button>
          ) : (
            <button
              type="submit"
              disabled={!ready || pending || !text.trim()}
              aria-label={t.coach.chat.send}
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent-600 text-white transition disabled:bg-neutral-200 disabled:text-neutral-400"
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
            {/* Not a draft from scratch: the trainer's own program, from its PDF (its own page). */}
            <li>
              <Link to="/allenamento/schede/importa" className="block w-full rounded-2xl bg-neutral-100 px-4 py-3 text-left">
                <p className="font-semibold text-neutral-900">{t.coach.chat.importAction.label}</p>
                <p className="text-xs text-neutral-500">{t.coach.chat.importAction.hint}</p>
              </Link>
            </li>
          </ul>
        </Sheet>
      )}
      {renaming && chat && (
        <Sheet title={t.coach.chat.renameChat} onClose={() => setRenaming(false)}>
          <RenameChat chatId={chat} initial={title ?? ''} onDone={() => setRenaming(false)} />
        </Sheet>
      )}
      {chats && (
        <ChatsSheet
          current={chat}
          onOpen={(id) => {
            setChats(false)
            if (id !== chat) show(id)
          }}
          onClose={() => setChats(false)}
        />
      )}
    </div>
  )
}

// An element's height, kept up to date (the composer grows with its text and with the error and voice lines).
function useHeight<E extends HTMLElement>() {
  const ref = useRef<E>(null)
  const [height, setHeight] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, height] as const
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
  if (m.kind === 'meal') return <MealCard m={m} />
  if (m.kind === 'confirm') return <ConfirmCard m={m} />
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

// A meal the user told the coach about: the estimated lines, to fix, then "Aggiungi a cena". Nothing is in the
// diary until that tap; the entries go through the diary's own route, then the card is marked as added.
function MealCard({ m }: { m: ChatMessage }) {
  const meal = m.data as ChatMeal
  const [slot, setSlot] = useState<MealSlot>(meal.slot)
  const [lines, setLines] = useState<Line[]>(() => meal.items.map((i, key) => ({ ...i, key })))
  const add = useAddEntries(meal.date)
  const logged = useMealLogged()
  const day = formatDay(meal.date)
  const kcal = Math.round(lines.reduce((s, l) => s + l.kcal, 0))
  const pending = add.isPending || logged.isPending
  const save = () => {
    const items = lines.map(({ key: _, ...i }) => i)
    add.mutate(
      { mealSlot: slot, items: items.map(({ portion: _, ...i }) => ({ kind: 'quick' as const, ...i, estimated: true })) },
      { onSuccess: () => logged.mutate({ messageId: m.id, json: { date: meal.date, slot, items } }) },
    )
  }
  return (
    <li className="space-y-3 rounded-2xl bg-neutral-50 px-4 py-3 text-sm ring-1 ring-neutral-200">
      <p className="text-[11px] font-bold tracking-wider text-accent-700 uppercase">{t.coach.chat.meal.kicker(day)}</p>
      {meal.logged ? (
        <>
          <ul className="space-y-0.5">
            {meal.items.map((i) => (
              <li key={i.label} className="flex justify-between gap-3">
                <span className="min-w-0 truncate">{i.label}</span>
                <span className="shrink-0 text-neutral-500">{Math.round(i.kcal)} kcal</span>
              </li>
            ))}
          </ul>
          <p className="font-semibold text-accent-700">✓ {t.coach.chat.meal.added(t.labels.slots[meal.slot], day)}</p>
          <Link to="/alimentazione" search={{ d: meal.date }} className="block font-medium text-accent-700">
            {t.coach.chat.meal.openDay} →
          </Link>
        </>
      ) : meal.error || !meal.items.length ? (
        <p className="text-neutral-600">
          {meal.error && meal.error in t.errors.codes ? t.errors.codes[meal.error as keyof typeof t.errors.codes] : t.coach.chat.meal.failed}
        </p>
      ) : (
        <>
          <PillSelect
            size="sm"
            label={t.coach.chat.meal.slot}
            value={slot}
            onChange={setSlot}
            options={MEAL_SLOTS.map((s) => ({ value: s, label: t.labels.slots[s] }))}
          />
          {lines.length ? <EstimatedLines lines={lines} onChange={setLines} /> : <p className="text-neutral-500">{t.coach.chat.meal.empty}</p>}
          {meal.note && <p className="text-xs text-neutral-500">{meal.note}</p>}
          <p className="text-xs text-neutral-500">{t.coach.chat.meal.check}</p>
          {(add.error ?? logged.error) && <p className="text-xs text-red-600">{(add.error ?? logged.error)!.message}</p>}
          <button
            type="button"
            disabled={!lines.length || pending}
            onClick={save}
            className="rounded-full bg-accent-600 px-4 py-2 text-xs font-bold text-white uppercase disabled:bg-neutral-200 disabled:text-neutral-400"
          >
            {pending ? '…' : `${t.nutrition.meal.addTo(slot)} · ${kcal} kcal`}
          </button>
        </>
      )}
    </li>
  )
}

// What the coach offered to do besides meals and drafts (a profile note, a weigh-in, an activity, a report to
// the team): editable, done only on the button. The weigh-in and the activity are saved through their own
// routes first, as from their pages; then the card is marked done.
const numFmt = new Intl.NumberFormat(intl, { maximumFractionDigits: 1, useGrouping: false })

function ConfirmCard({ m }: { m: ChatMessage }) {
  const card = m.data as ChatConfirm
  const [edit, setEdit] = useState(card)
  const confirm = useConfirmCard()
  const weight = useSaveWeight(card.kind === 'peso' ? card.date : '')
  const activity = useLogActivity()
  const tc = t.coach.chat.confirm
  const pending = confirm.isPending || weight.isPending || activity.isPending
  const error = confirm.error ?? weight.error ?? activity.error
  const done = (json: typeof edit) => confirm.mutate({ messageId: m.id, json: (({ done: _, ...a }) => a)(json) })
  const kg = (n: number) => numFmt.format(n)

  const button = (label: string, disabled: boolean, onClick: () => void) => (
    <button
      type="button"
      disabled={disabled || pending}
      onClick={onClick}
      className="rounded-full bg-accent-600 px-4 py-2 text-xs font-bold text-white uppercase disabled:bg-neutral-200 disabled:text-neutral-400"
    >
      {pending ? '…' : label}
    </button>
  )
  const kicker = (text: string) => <p className="text-[11px] font-bold tracking-wider text-accent-700 uppercase">{text}</p>
  const doneLine = (text: string) => <p className="font-semibold text-accent-700">✓ {text}</p>

  let body
  if (edit.kind === 'profilo') {
    body = (
      <>
        {kicker(`${tc.memory.kicker} · ${tc.fields[edit.field]}`)}
        {card.done ? (
          <>
            <p className="text-neutral-700">{edit.text}</p>
            {doneLine(tc.memory.done)}
          </>
        ) : (
          <>
            <Input value={edit.text} maxLength={300} onChange={(e) => setEdit({ ...edit, text: e.target.value })} />
            {button(tc.memory.save, !edit.text.trim(), () => done({ ...edit, text: edit.text.trim() }))}
          </>
        )}
      </>
    )
  } else if (edit.kind === 'peso') {
    const value = edit.kg
    body = (
      <>
        {kicker(tc.weight.kicker(formatDay(edit.date)))}
        {card.done ? (
          doneLine(tc.weight.done(kg(edit.kg)))
        ) : (
          <>
            <div className="flex items-center gap-2">
              <Input
                inputMode="decimal"
                className="w-24! text-right"
                aria-label="kg"
                defaultValue={kg(value)}
                onChange={(e) => setEdit({ ...edit, kg: parseDecimal(e.target.value) ?? 0 })}
              />
              <span className="text-neutral-500">kg</span>
            </div>
            {button(tc.weight.save(kg(edit.kg)), !(edit.kg > 20 && edit.kg < 400), () => weight.mutate({ weightKg: edit.kg }, { onSuccess: () => done(edit) }))}
          </>
        )}
      </>
    )
  } else if (edit.kind === 'attivita') {
    const label = activityOf(edit.activity)?.label ?? edit.activity
    body = (
      <>
        {kicker(tc.activity.kicker(label, formatDay(edit.date)))}
        {card.done ? (
          doneLine(tc.activity.done(edit.minutes))
        ) : (
          <>
            <div className="flex gap-3">
              <Field label={tc.activity.minutes}>
                <Input
                  inputMode="numeric"
                  className="w-24!"
                  defaultValue={String(edit.minutes)}
                  onChange={(e) => setEdit({ ...edit, minutes: parseDecimal(e.target.value) ?? 0 })}
                />
              </Field>
              <Field label={tc.activity.km}>
                <Input
                  inputMode="decimal"
                  className="w-24!"
                  defaultValue={edit.km ? kg(edit.km) : ''}
                  onChange={(e) => setEdit({ ...edit, km: parseDecimal(e.target.value) })}
                />
              </Field>
            </div>
            {button(tc.activity.save, !(edit.minutes >= 1), () =>
              activity.mutate(
                { date: edit.date, activity: edit.activity, durationMin: edit.minutes, distanceKm: edit.km ?? null, rpe: edit.rpe ?? null },
                { onSuccess: () => done(edit) },
              ),
            )}
          </>
        )}
      </>
    )
  } else {
    body = (
      <>
        {kicker(tc.report.kicker)}
        {card.done ? (
          <>
            <p className="text-neutral-700">
              <b>{tc.types[edit.type]}</b> · {edit.text}
            </p>
            {doneLine(tc.report.done)}
          </>
        ) : (
          <>
            <PillSelect
              size="sm"
              left
              label={tc.report.kicker}
              value={edit.type}
              onChange={(type) => setEdit({ ...edit, type })}
              options={FEEDBACK_TYPES.map((v) => ({ value: v, label: tc.types[v] }))}
            />
            <TextArea rows={3} maxLength={FEEDBACK_MAX} value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} />
            <p className="text-xs text-neutral-500">{tc.report.hint}</p>
            {button(tc.report.send, edit.text.trim().length < 3, () => done({ ...edit, text: edit.text.trim() }))}
          </>
        )}
      </>
    )
  }
  return (
    <li className="space-y-3 rounded-2xl bg-neutral-50 px-4 py-3 text-sm ring-1 ring-neutral-200">
      {body}
      {error && <p className="text-xs text-red-600">{error.message}</p>}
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
          <Waiting {...(running.length > 1 ? WAITS.revisione : waitFor(first))} startedAt={first.createdAt} compact />
        </div>
      )}
    </li>
  )
}

// A draft followed from "in preparazione" to "da approvare".
const made = new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function ProposalCard({ p }: { p: NonNullable<ChatMessage['proposal']> }) {
  return (
    <li>
      <Link
        to="/coach/$id"
        params={{ id: String(p.id) }}
        className="flex items-center justify-between gap-3 rounded-2xl bg-neutral-50 px-4 py-3 text-sm ring-1 ring-neutral-200"
      >
        <span className="min-w-0">
          <span className="font-semibold">
            {KIND_LABELS[p.kind]}
            {p.origin === 'revisione' && <span className="font-normal text-neutral-500"> · {t.coach.review}</span>}
            {p.origin === 'importazione' && (
              <span className="font-normal text-neutral-500"> · {p.kind === 'piano_alimentare' ? t.coach.fromDietitian : t.coach.fromPdf}</span>
            )}
          </span>
          {/* Which draft this is, when a chat has several alike: what was asked (or corrected), else when it was made. */}
          <span className="block truncate text-xs text-neutral-500">{p.request ? `«${p.request}»` : made.format(new Date(p.createdAt))}</span>
        </span>
        <DraftStatus status={p.status} />
      </Link>
      {p.status === 'in_corso' && (
        <div className="mt-2">
          <Waiting {...waitFor(p)} startedAt={p.createdAt} compact />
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
function RenameChat({ chatId, initial, onDone }: { chatId: number; initial: string; onDone: () => void }) {
  const rename = useRenameChat()
  const [title, setTitle] = useState(initial)
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (title.trim()) rename.mutate({ chatId, title: title.trim() }, { onSuccess: onDone })
      }}
    >
      <Field label={t.coach.chat.chatName}>
        <Input value={title} maxLength={80} autoFocus onChange={(e) => setTitle(e.target.value)} />
      </Field>
      {rename.error && <p className="text-sm text-red-600">{rename.error.message}</p>}
      <Button type="submit" className="w-full" disabled={!title.trim() || rename.isPending}>
        {t.common.save}
      </Button>
    </form>
  )
}

type DraftChip = { id: number; kind: ProposalRow['kind']; status: ProposalRow['status']; origin: ProposalRow['origin'] }

// What the coach prepared in a chat, per kind: "3 schede, di cui 1 approvata · 1 piano alimentare, approvato".
function draftsSummary(drafts: DraftChip[]) {
  return (['scheda', 'piano_alimentare'] as const)
    .map((kind) => {
      const of = drafts.filter((d) => d.kind === kind)
      return of.length ? t.coach.chat.draftsOfKind[kind](of.length, of.filter((d) => d.status === 'approvata').length) : null
    })
    .filter(Boolean)
    .join(' · ')
}

// One draft the coach made (the ones outside any chat): kind, where it came from and its status; opens the draft.
function DraftLink({ p }: { p: DraftChip }) {
  return (
    <Link to="/coach/$id" params={{ id: String(p.id) }} className="flex items-center gap-1.5 rounded-full bg-neutral-100 px-2.5 py-1 text-xs text-neutral-700">
      <b className="font-semibold text-neutral-900">{KIND_LABELS[p.kind]}</b>
      {p.origin === 'revisione' && <span>· {t.coach.review}</span>}
      {p.origin === 'importazione' && <span>· {p.kind === 'piano_alimentare' ? t.coach.fromDietitian : t.coach.fromPdf}</span>}
      <span className={p.status === 'bozza' ? 'font-semibold text-accent-700' : p.status === 'errore' ? 'text-red-600' : 'text-neutral-500'}>
        · {STATUS_LABELS[p.status]}
      </span>
    </Link>
  )
}

type ChatRow = NonNullable<ReturnType<typeof useChats>['data']>[number]
type ChatGroup = keyof typeof t.coach.chat.chatGroups

// Which group of the list a chat falls in, by the day it was last used (the phone's local day).
function chatGroup(lastAt: number, now = new Date()): ChatGroup {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((day(now) - day(new Date(lastAt * 1000))) / 86_400_000)
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : days < 7 ? 'week' : 'earlier'
}

const timeFmt = new Intl.DateTimeFormat(intl, { hour: '2-digit', minute: '2-digit' })
const weekdayFmt = new Intl.DateTimeFormat(intl, { weekday: 'short' })
const shortDateFmt = new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'short' })
const chatTime = (lastAt: number, group: ChatGroup) =>
  (group === 'today' || group === 'yesterday' ? timeFmt : group === 'week' ? weekdayFmt : shortDateFmt).format(new Date(lastAt * 1000))

// One conversation in the list: its name, when, how it ended, and what waits in it (meals to add, drafts to approve).
function ChatItem({ c, group, current, onOpen }: { c: ChatRow; group: ChatGroup; current: boolean; onOpen: (id: number) => void }) {
  const drafts = c.proposals.filter((p) => p.status === 'bozza').length
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(c.id)}
        aria-current={current || undefined}
        className={`block w-full space-y-1 rounded-2xl px-3 py-2.5 text-left ${current ? 'bg-accent-600/15 ring-1 ring-accent-600/40' : 'active:bg-neutral-100'}`}
      >
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate font-semibold text-neutral-900">{c.title}</span>
          <span className="shrink-0 text-xs text-neutral-500 tabular-nums">{chatTime(c.lastAt, group)}</span>
        </span>
        {c.preview && <span className="line-clamp-2 text-[13px] leading-snug text-neutral-600">{c.preview.replace(/\*\*(.+?)\*\*/g, '$1')}</span>}
        {(current || c.mealsToAdd > 0 || c.toConfirm > 0 || drafts > 0) && (
          <span className="flex flex-wrap gap-1.5 pt-0.5">
            {current && <span className="rounded-full bg-accent-600 px-2 py-0.5 text-[11px] font-bold text-white uppercase">{t.coach.chat.openNow}</span>}
            {c.toConfirm > 0 && (
              <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-accent-700">{t.coach.chat.toConfirm(c.toConfirm)}</span>
            )}
            {c.mealsToAdd > 0 && (
              <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-accent-700">{t.coach.chat.mealsToAdd(c.mealsToAdd)}</span>
            )}
            {drafts > 0 && (
              <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-accent-700">{t.coach.chat.draftsToApprove(drafts)}</span>
            )}
          </span>
        )}
        {/* The summary only when it says more than the badge (something approved, failed or in progress). */}
        {drafts < c.proposals.length && <span className="block text-xs text-neutral-500">{draftsSummary(c.proposals)}</span>}
      </button>
    </li>
  )
}

// The previous conversations, each with the drafts the coach made in it: tap to reopen one (it continues where
// it was). A chat is deleted from inside it (its drafts stay, under "Altre proposte").
function ChatsSheet({ current, onOpen, onClose }: { current: number | undefined; onOpen: (id: number) => void; onClose: () => void }) {
  const { data } = useChats()
  const proposals = useProposals()
  // Drafts asked outside the chat (the first setup) or whose chat was deleted.
  const inChats = new Set(data?.flatMap((c) => c.proposals.map((p) => p.id)))
  const loose = data ? (proposals.data ?? []).filter((p) => !inChats.has(p.id)) : []
  return (
    <Sheet title={t.coach.chat.chats} onClose={onClose}>
      {!data ? (
        <Loading size="sm" />
      ) : !data.length && !loose.length ? (
        <p>{t.coach.chat.noChats}</p>
      ) : (
        <>
          {(Object.keys(t.coach.chat.chatGroups) as ChatGroup[]).map((g) => {
            const chats = data.filter((c) => chatGroup(c.lastAt) === g)
            return (
              chats.length > 0 && (
                <section key={g} className="space-y-1 pb-3">
                  <p className="px-3 text-[11px] font-bold tracking-wider text-neutral-500 uppercase">{t.coach.chat.chatGroups[g]}</p>
                  <ul className="space-y-1">
                    {chats.map((c) => (
                      <ChatItem key={c.id} c={c} group={g} current={c.id === current} onOpen={onOpen} />
                    ))}
                  </ul>
                </section>
              )
            )
          })}
          {loose.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="text-[11px] font-bold tracking-wider text-neutral-500 uppercase">{t.coach.chat.otherProposals}</p>
              <div className="flex flex-wrap gap-1.5">
                {loose.map((p) => (
                  <DraftLink key={p.id} p={p} />
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </Sheet>
  )
}
