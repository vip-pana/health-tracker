import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { Sheet } from '@/web/components/Sheet'
import { Button, Input, Loading, TextArea } from '@/web/components/ui'
import { parseDecimal } from '@/web/lib/num'
import { useFinishSession, useSession, type SessionView } from '@/web/lib/training'
import { EFFORT } from '@/shared/effort'
import { buzz } from '@/web/lib/haptics'

export const Route = createFileRoute('/allenamento/fatica/$id')({ component: EffortPage })

/*
  After the session (the clock already stopped): how hard was it? A big number with its meaning
  and a full-width slider at the bottom to drag across 1–10. ✕ skips, ✓ saves. Duration and a
  note live in a small sheet.
*/
function EffortPage() {
  const id = Number(Route.useParams().id)
  const { data } = useSession(id)
  if (!data)
    return (
      <div className="flex h-dvh bg-white">
        <Loading />
      </div>
    )
  return <Effort view={data} />
}

function Effort({ view }: { view: SessionView }) {
  const { session, items } = view
  const navigate = useNavigate()
  const finish = useFinishSession(session.id)
  const [rpe, setRpe] = useState<number | null>(session.rpe ? Math.round(session.rpe) : null)
  const [openedAt] = useState(() => Date.now())
  const elapsed = Math.min(180, Math.max(1, Math.round((openedAt - new Date(session.createdAt).getTime()) / 60000)))
  const [minutes, setMinutes] = useState(String(Math.round(session.durationMin ?? elapsed)))
  const [notes, setNotes] = useState(session.notes ?? '')
  const [details, setDetails] = useState(false)
  const sets = items.reduce((s, i) => s + i.sets.length, 0)
  const leave = () => navigate({ to: '/allenamento', replace: true })

  useEffect(() => {
    const html = document.documentElement
    const previous = html.style.overflow
    html.style.overflow = 'hidden'
    return () => {
      html.style.overflow = previous
    }
  }, [])

  const save = () =>
    finish
      .mutateAsync({ durationMin: parseDecimal(minutes) ?? elapsed, rpe, notes: notes.trim() || null })
      .then(leave)
      .catch(() => {})

  const effort = rpe ? EFFORT[rpe - 1]! : null

  return (
    <div className="mx-auto flex h-dvh max-w-xl flex-col bg-white pt-[max(0.75rem,env(safe-area-inset-top))]">
      <header className="flex items-center gap-3 px-4 pb-2">
        <button
          type="button"
          aria-label="Salta"
          onClick={leave}
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-lg"
        >
          ✕
        </button>
        <p className="min-w-0 flex-1 truncate text-center text-sm font-bold tracking-wider uppercase">{session.label}</p>
        <button
          type="button"
          aria-label="Salva"
          disabled={finish.isPending}
          onClick={save}
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-600 text-lg font-bold text-white disabled:opacity-40"
        >
          ✓
        </button>
      </header>

      <div className="flex justify-center gap-2 px-4">
        <button type="button" className="rounded-full bg-neutral-100 px-3.5 py-1.5 text-xs font-semibold" onClick={() => setDetails(true)}>
          {parseDecimal(minutes) ?? elapsed}′ · {sets} serie
        </button>
        <button type="button" className="rounded-full bg-neutral-100 px-3.5 py-1.5 text-xs font-semibold" onClick={() => setDetails(true)}>
          {notes.trim() ? 'Nota per il coach ✓' : '+ Nota per il coach'}
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 text-center">
        <p className="text-[11px] font-bold tracking-wider text-neutral-500 uppercase">Quanto è stata faticosa?</p>
        <p key={rpe ?? 0} className="beat font-display text-[10rem] leading-none font-extrabold italic tabular-nums">
          {rpe ?? '–'}
        </p>
        <p className="font-display text-4xl leading-none font-extrabold uppercase">{effort?.label ?? 'Scorri qui sotto'}</p>
        <p className="mt-2 text-base text-neutral-600">{effort?.hint ?? 'Da 1 (facilissima) a 10 (massimale)'}</p>
        {finish.error && <p className="mt-2 text-sm text-red-600">{finish.error.message}</p>}
      </div>

      <EffortSlider value={rpe} onChange={setRpe} />

      {details && (
        <Sheet title="Dettagli" onClose={() => setDetails(false)}>
          <label className="block space-y-1">
            <span className="text-[11px] font-bold tracking-wider text-neutral-500 uppercase">Durata dell’allenamento (minuti)</span>
            <Input inputMode="numeric" value={minutes} placeholder={String(elapsed)} onChange={(e) => setMinutes(e.target.value)} />
            <span className="block text-xs text-neutral-500">
              Dal cronometro della sessione. Correggila se l’hai chiusa tardi o hai segnato le serie dopo: le kcal si calcolano da qui.
            </span>
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-bold tracking-wider text-neutral-500 uppercase">Nota per il coach</span>
            <TextArea
              rows={3}
              value={notes}
              placeholder="es. Pike push-up saltato: non capisco la posizione, cambiamolo. Spalla ok."
              onChange={(e) => setNotes(e.target.value)}
            />
            <span className="block text-xs text-neutral-500">Il coach la legge in chat e quando prepara la prossima scheda.</span>
          </label>
          <Button className="w-full" onClick={() => setDetails(false)}>
            Fatto
          </Button>
        </Sheet>
      )}
    </div>
  )
}

// Full-width bottom slider: ten columns, filled up to the value; tap or drag anywhere on it.
function EffortSlider({ value, onChange }: { value: number | null; onChange: (v: number) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const pick = (clientX: number) => {
    const r = box.current!.getBoundingClientRect()
    const v = Math.min(10, Math.max(1, Math.ceil(((clientX - r.left) / r.width) * 10)))
    if (v !== value) {
      buzz(8)
      onChange(v)
    }
  }
  return (
    <div
      ref={box}
      role="slider"
      aria-label="Fatica"
      aria-valuemin={1}
      aria-valuemax={10}
      aria-valuenow={value ?? undefined}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') onChange(Math.min(10, (value ?? 0) + 1))
        if (e.key === 'ArrowLeft') onChange(Math.max(1, (value ?? 2) - 1))
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        pick(e.clientX)
      }}
      onPointerMove={(e) => e.buttons && pick(e.clientX)}
      className="relative h-[34dvh] min-h-44 shrink-0 touch-none bg-neutral-100 select-none"
    >
      <div className="absolute inset-y-0 left-0 bg-accent-600 transition-[width] duration-150 ease-out" style={{ width: `${(value ?? 0) * 10}%` }} />
      <div className="absolute inset-0 grid grid-cols-10 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {Array.from({ length: 10 }, (_, i) => (
          <div key={i} className="relative flex items-end justify-center">
            {i > 0 && <span className={value && i < value ? 'absolute top-0 left-0 h-6 w-px bg-black/40' : 'absolute top-0 left-0 h-6 w-px bg-neutral-300'} />}
            <span className={value && i < value ? 'text-sm font-semibold text-black/60' : 'text-sm font-semibold text-neutral-500'}>{i + 1}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
