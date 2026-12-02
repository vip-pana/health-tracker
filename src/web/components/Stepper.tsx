import { useState, type FocusEvent } from 'react'
import { t } from '@/web/lib/i18n'
import { numText, parseDecimal } from '@/web/lib/num'

const w = t.training.session

// Select all after the tap is through: iOS drops a selection made during focus and leaves the caret instead.
const selectAll = (e: FocusEvent<HTMLInputElement>) => {
  const el = e.currentTarget
  setTimeout(() => el.setSelectionRange(0, el.value.length), 0)
}

function Bump({ label, sign, small, onClick }: { label: string; sign: '−' | '+'; small?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={sign === '+' ? w.more(label) : w.less(label)}
      className={`flex ${small ? 'size-8' : 'size-10'} shrink-0 items-center justify-center rounded-full bg-neutral-200 text-xl font-bold`}
      onClick={onClick}
    >
      {sign}
    </button>
  )
}

/*
  A number with − and +, still typeable: the value is an input (decimal keyboard). The field is text, as
  the user types it (12,5 in Italian); parse it with parseDecimal. An empty field shows "–".
*/
export function Stepper({
  label,
  value,
  onChange,
  step,
  first,
  max,
  highlight,
  small,
  className = '',
}: {
  label: string
  value: string
  onChange: (v: string) => void
  step: number
  // The value the first "+" gives an empty field (default: one step).
  first?: number
  max?: number
  // Still to fill in: ringed in the accent.
  highlight?: boolean
  small?: boolean
  className?: string
}) {
  const bump = (d: number) => {
    const current = parseDecimal(value)
    const next = !current && d > 0 && first ? first : Math.max(0, (current ?? 0) + d)
    onChange(numText(max == null ? next : Math.min(max, next)))
  }
  return (
    <div className={`rounded-2xl bg-neutral-100 p-2 ${highlight ? 'ring-2 ring-accent-600' : ''} ${className}`}>
      <p className="truncate text-center text-[10px] font-bold tracking-wider text-neutral-500 uppercase">{label}</p>
      <div className="flex items-center">
        <Bump label={label} sign="−" small={small} onClick={() => bump(-step)} />
        <input
          inputMode="decimal"
          aria-label={label}
          value={value}
          placeholder="–"
          onChange={(e) => onChange(e.target.value)}
          onFocus={selectAll}
          // Shrinks with the digits so a decimal load (102,5) still fits between the buttons.
          className={`w-full min-w-0 bg-transparent text-center font-display font-extrabold tabular-nums outline-none placeholder:text-neutral-400 ${
            small ? (value.length > 4 ? 'text-xl' : 'text-2xl') : value.length > 3 ? 'text-2xl' : 'text-4xl'
          }`}
        />
        <Bump label={label} sign="+" small={small} onClick={() => bump(step)} />
      </div>
    </div>
  )
}

/*
  A range (8–12 reps, 30–45 s) in one stepper: tap the low or the high end to pick which one − and +
  move (the high end by default); both stay typeable. Moving one end past the other drags it along.
*/
export function RangeStepper({
  label,
  min,
  max,
  onChange,
  step,
  limit,
}: {
  label: string
  min: string
  max: string
  onChange: (min: string, max: string) => void
  step: number
  limit?: number
}) {
  const [end, setEnd] = useState<'min' | 'max'>('max')
  const bump = (d: number) => {
    const lo = parseDecimal(min)
    const hi = parseDecimal(max)
    const clamp = (n: number) => Math.max(1, limit == null ? n : Math.min(limit, n))
    if (end === 'min') {
      const next = clamp((lo ?? hi ?? 0) + d)
      onChange(numText(next), numText(hi != null && hi < next ? next : hi))
    } else {
      const next = clamp((hi ?? lo ?? 0) + d)
      onChange(numText(lo != null && lo > next ? next : lo), numText(next))
    }
  }
  const field = (which: 'min' | 'max') => (
    <input
      inputMode="numeric"
      aria-label={`${label} ${which === 'min' ? '(min)' : '(max)'}`}
      value={which === 'min' ? min : max}
      placeholder="–"
      onChange={(e) => (which === 'min' ? onChange(e.target.value, max) : onChange(min, e.target.value))}
      onFocus={(e) => {
        setEnd(which)
        selectAll(e)
      }}
      className={`w-[2.6ch] min-w-0 rounded-md bg-transparent text-center font-display text-2xl font-extrabold tabular-nums outline-none placeholder:text-neutral-400 ${
        end === which ? 'text-neutral-900 underline decoration-accent-600 decoration-2 underline-offset-4' : 'text-neutral-500'
      }`}
    />
  )
  return (
    <div className="rounded-2xl bg-neutral-100 p-2">
      <p className="truncate text-center text-[10px] font-bold tracking-wider text-neutral-500 uppercase">{label}</p>
      <div className="flex items-center">
        <Bump label={label} sign="−" small onClick={() => bump(-step)} />
        <div className="flex min-w-0 flex-1 items-baseline justify-center">
          {field('min')}
          <span className="px-0.5 font-display text-xl font-bold text-neutral-400">–</span>
          {field('max')}
        </div>
        <Bump label={label} sign="+" small onClick={() => bump(step)} />
      </div>
    </div>
  )
}
