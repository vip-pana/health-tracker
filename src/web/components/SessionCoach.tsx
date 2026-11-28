import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { t } from '@/web/lib/i18n'
import { targetLabel } from '@/web/lib/training'
import { useVisibleViewport } from '@/web/lib/viewport'
import { stopListening } from '@/web/lib/voice'
import { streaming, useVoiceTurns } from '@/web/lib/voice-turns'
import { useApplySwaps, useCoachStatus, useSendSessionMessage, useSessionChat, type SessionMessage, type SessionSwaps } from '@/web/lib/coach'
import { IconArrowUp, IconBack, IconMic, IconStop } from './icons'

const w = t.training.session.coach

/*
  The coach during a workout, over the session (which stays mounted underneath: rest timer and card are
  where they were). Its own thread per session. It knows the day and the exercise on screen; when
  something can't be done today it offers swaps, applied to this session only with "Applica".
*/
export function SessionCoach({ sessionId, exercise, onClose }: { sessionId: number; exercise: { id: number; name: string } | null; onClose: () => void }) {
  const vp = useVisibleViewport()
  const status = useCoachStatus()
  const { data } = useSessionChat(sessionId)
  const send = useSendSessionMessage(sessionId)
  const voice = useVoiceTurns({
    isPending: send.isPending,
    partial: send.partial,
    mutate: (v, opts) => send.mutate({ ...v, exerciseId: exercise?.id ?? null }, opts),
  })
  const [text, setText] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const messages = data ?? []
  const ready = !!status.data?.enabled
  const pending = send.isPending

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' })
  }, [messages.length, pending, vp.height, send.partial.length])

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`
  }, [text])

  const ask = (message: string) => {
    if (!message || pending) return
    voice.silence()
    send.mutate({ message, exerciseId: exercise?.id ?? null }, { onError: () => setText((cur) => cur || message) })
  }
  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    const message = text.trim()
    setText('')
    ask(message)
  }
  const talk = async () => {
    if (voice.listening) return void stopListening()
    const heard = await voice.listen(setText)
    setText('')
    if (heard && !pending) voice.ask(heard)
  }

  return (
    <div className="fixed inset-x-0 z-40 mx-auto flex max-w-xl flex-col bg-white" style={{ top: vp.top, height: vp.height }}>
      <header className="flex items-center gap-1 border-b border-neutral-100 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <button type="button" className="rounded-full p-2 text-neutral-600" onClick={onClose} aria-label={t.common.back}>
          <IconBack className="size-6" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="font-display text-2xl leading-none font-extrabold uppercase">{w.title}</p>
          {exercise && <p className="truncate text-xs text-neutral-500">{w.about(exercise.name)}</p>}
        </div>
      </header>

      <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        {status.data && !ready ? (
          <p className="mt-6 text-center text-sm text-neutral-500">{w.disabled}</p>
        ) : messages.length === 0 && !pending ? (
          <div className="flex h-full flex-col justify-end gap-4 pb-2">
            <div className="space-y-1">
              <p className="text-[15px] text-neutral-600">{w.intro}</p>
              <p className="text-xs text-neutral-500">{t.coach.chat.disclaimer}</p>
            </div>
            <div className="space-y-2">
              {w.examples(exercise?.name ?? null).map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={!ready}
                  onClick={() => ask(q)}
                  className="block w-full rounded-2xl border border-neutral-200 px-4 py-3 text-left text-sm text-neutral-700"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <ul className="space-y-5">
            {messages.map((m) => (
              <Message key={m.id} m={m} sessionId={sessionId} />
            ))}
            {pending && (
              <>
                <li className="flex justify-end">
                  <div className="max-w-[85%] rounded-3xl bg-neutral-100 px-4 py-2.5 text-[15px] whitespace-pre-line opacity-70">{send.variables?.message}</div>
                </li>
                <li>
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
        {send.error && <p className="px-2 pb-2 text-sm text-red-600">{send.error.message}</p>}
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
        <form onSubmit={submit} className="flex items-end gap-2 rounded-[1.75rem] border border-neutral-200 bg-neutral-50 p-1.5 pl-4">
          <textarea
            ref={box}
            rows={1}
            value={text}
            placeholder={voice.listening ? t.coach.chat.listening : w.placeholder}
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
    </div>
  )
}

function Message({ m, sessionId }: { m: SessionMessage; sessionId: number }) {
  if (m.role === 'user')
    return (
      <li className="flex justify-end">
        <div className="max-w-[85%] rounded-3xl bg-neutral-100 px-4 py-2.5 text-[15px] whitespace-pre-line">{m.content}</div>
      </li>
    )
  if (m.kind === 'swaps') return <SwapsCard id={m.id} data={m.data as SessionSwaps} sessionId={sessionId} />
  return <li className="text-[15px] leading-relaxed whitespace-pre-line text-neutral-800">{m.content}</li>
}

// The exercises the coach offered to change, for this session only: nothing moves until "Applica".
function SwapsCard({ id, data, sessionId }: { id: number; data: SessionSwaps; sessionId: number }) {
  const apply = useApplySwaps(sessionId)
  return (
    <li className="space-y-3 rounded-3xl border border-neutral-200 p-4">
      <div>
        <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{w.swapsTitle}</p>
        <p className="text-xs text-neutral-500">{w.swapsHint}</p>
      </div>
      <ul className="space-y-1 text-sm">
        {data.swaps.map((s) => (
          <li key={s.slot} className="flex flex-wrap items-baseline gap-x-2">
            {s.from !== s.toName && (
              <>
                <span className="text-neutral-500 line-through">{s.from}</span>
                <span aria-hidden>→</span>
              </>
            )}
            <span className="font-semibold text-neutral-900">{s.toName}</span>
            {s.shown && <span className="text-neutral-600">{targetLabel(s.shown)}</span>}
          </li>
        ))}
      </ul>
      {apply.error && <p className="text-sm text-red-600">{apply.error.message}</p>}
      {data.applied ? (
        <p className="text-sm font-semibold text-accent-700">{w.applied}</p>
      ) : (
        <button
          type="button"
          disabled={apply.isPending}
          onClick={() => apply.mutate(id)}
          className="w-full rounded-full bg-accent-600 py-2.5 text-sm font-bold tracking-wide text-white uppercase disabled:opacity-50"
        >
          {w.apply}
        </button>
      )}
    </li>
  )
}
