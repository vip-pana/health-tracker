import { useEffect, useState } from 'react'
import { factDeck, type FactTopic } from '@/web/lib/facts'
import { t } from '@/web/lib/i18n'

/*
  While the AI works (a plan takes minutes, an estimate or a reply some seconds): an estimated
  progress bar, the step it is probably on, and a "Lo sapevi?" fact that changes every 10 s
  (tap for the next one). The progress is a guess from the typical duration, never reaches 100%
  on its own, and says so once the typical time has passed.
*/

const FACT_EVERY = 10

export function Waiting({
  title,
  steps,
  expectedSec,
  startedAt,
  topics,
  compact,
}: {
  title: string
  steps: readonly string[]
  expectedSec: number
  // When the work started (a proposal's createdAt); defaults to when this appeared.
  startedAt?: Date | string | number
  topics: readonly FactTopic[]
  // Smaller, for inside a chat or a meal card.
  compact?: boolean
}) {
  const [start] = useState(() => (startedAt ? new Date(startedAt).getTime() : Date.now()))
  const [now, setNow] = useState(() => Date.now())
  const [deck] = useState(() => factDeck(topics))
  const [skip, setSkip] = useState(0)

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  const elapsed = Math.max(0, (now - start) / 1000)
  // Eases towards 95%: fast at first, never "done" before the reply is.
  const progress = Math.min(0.95, 1 - Math.exp((-1.6 * elapsed) / expectedSec))
  const late = elapsed > expectedSec * 1.2
  const step = late ? t.coach.waiting.late : steps[Math.min(steps.length - 1, Math.floor((elapsed / expectedSec) * steps.length))]
  const fact = deck.length ? deck[(Math.floor(elapsed / FACT_EVERY) + skip) % deck.length] : null
  const left = Math.max(0, Math.round(expectedSec - elapsed))

  return (
    <div className={compact ? 'space-y-2.5 rounded-2xl bg-neutral-50 p-3.5' : 'space-y-4 rounded-3xl bg-neutral-50 p-5'} role="status" aria-live="polite">
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <p className={compact ? 'text-sm font-semibold' : 'font-semibold'}>{title}</p>
          <p className="shrink-0 text-xs text-neutral-500 tabular-nums">{late || left === 0 ? `${Math.round(elapsed)} s` : `~${left} s`}</p>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-neutral-200">
          <div className="h-full rounded-full bg-accent-600 transition-[width] duration-1000 ease-linear" style={{ width: `${progress * 100}%` }} />
        </div>
        <p key={step} className="animate-[fade-in_400ms_ease] text-xs text-neutral-500">
          {step}
        </p>
      </div>
      {fact && (
        <button type="button" className="block w-full rounded-2xl bg-accent-50 p-3.5 text-left ring-1 ring-accent-200" onClick={() => setSkip((s) => s + 1)}>
          <span className="text-[10px] font-bold tracking-wider text-accent-700 uppercase">{t.coach.waiting.didYouKnow}</span>
          <span key={fact} className="mt-1 block animate-[fade-in_400ms_ease] text-sm text-neutral-800">
            {fact}
          </span>
          <span className="mt-1.5 block text-right text-[10px] text-neutral-400">{t.coach.waiting.another}</span>
        </button>
      )}
    </div>
  )
}

// Typical waits with qwen3.5-122b (benchmark 2026-12-01, SPEC §9.3): what each AI call is probably doing meanwhile.
// Not for the chat: its reply streams in within a second, so it only shows three dots until then.
export const WAITS = {
  piano_alimentare: { ...t.coach.waiting.piano_alimentare, expectedSec: 120, topics: ['cibo'] as FactTopic[] },
  scheda: { ...t.coach.waiting.scheda, expectedSec: 60, topics: ['allenamento'] as FactTopic[] },
  // The trainer's program, copied from its PDF.
  importazione: { ...t.coach.waiting.importazione, expectedSec: 30, topics: ['allenamento'] as FactTopic[] },
  // The nutritionist's meal plan, copied the same way.
  importazionePiano: { ...t.coach.waiting.importazionePiano, expectedSec: 45, topics: ['cibo'] as FactTopic[] },
  // A weekly review: plan and program are drafted side by side, shown as one wait.
  revisione: { ...t.coach.waiting.revisione, expectedSec: 120, topics: ['cibo', 'allenamento'] as FactTopic[] },
  stima: { ...t.coach.waiting.stima, expectedSec: 3, topics: ['cibo'] as FactTopic[] },
} as const

// The wait of a draft: an import shows what it copies, the others what they make.
export const waitFor = (p: { kind: 'piano_alimentare' | 'scheda'; origin: string }) =>
  WAITS[p.origin === 'importazione' ? (p.kind === 'piano_alimentare' ? 'importazionePiano' : 'importazione') : p.kind]
