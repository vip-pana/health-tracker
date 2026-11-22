import { useState } from 'react'
import { t } from '@/web/lib/i18n'

// How to make a dish, as the coach suggested it: always labeled as an indication, not a verified recipe.
// Closed by default (one tappable line): the steps open only when asked.
export function Prep({ text }: { text: string | null | undefined }) {
  const [open, setOpen] = useState(false)
  if (!text?.trim()) return null
  const steps = text
    .split(/\n+/)
    .map((s) => s.replace(/^\s*(\d+[.)]|[-•])\s*/, '').trim())
    .filter(Boolean)
  return (
    <div className="rounded-xl bg-neutral-100">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left"
      >
        <span className="text-[10px] font-bold tracking-wider text-neutral-500 uppercase">{t.nutrition.prep.title}</span>
        <Chevron open={open} />
      </button>
      {open && (
        <div className="space-y-1 px-3 pb-2.5">
          <ol className="space-y-0.5 text-sm text-neutral-700">
            {steps.map((s, i) => (
              <li key={i} className="flex gap-2">
                <span className="shrink-0 font-semibold text-neutral-500 tabular-nums">{i + 1}.</span>
                <span className="min-w-0">{s}</span>
              </li>
            ))}
          </ol>
          <p className="text-[11px] text-neutral-500">{t.nutrition.prep.disclaimer}</p>
        </div>
      )}
    </div>
  )
}

// The accordion's arrow: down when closed, up when open.
export function Chevron({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className={`size-4 shrink-0 text-neutral-500 transition-transform ${open ? 'rotate-180' : ''}`}>
      <path d="M5 7.5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
