import { useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' }

export function Button({ variant = 'primary', className, ...props }: ButtonProps) {
  return (
    <button
      className={cx(
        'rounded-full px-5 py-3 text-sm font-bold tracking-wide uppercase transition active:scale-[0.98] disabled:opacity-40',
        variant === 'primary' && 'bg-accent-600 text-white active:bg-accent-500',
        variant === 'secondary' && 'bg-neutral-100 text-neutral-900 active:bg-neutral-200',
        variant === 'danger' && 'border border-red-200 text-red-600 active:bg-red-50',
        className,
      )}
      {...props}
    />
  )
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cx(
        'w-full rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-base text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-accent-600',
        className,
      )}
      {...props}
    />
  )
}

// A password field with an eye to show what was typed (on a phone a typo is easy and invisible).
export function PasswordInput({ className, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [shown, setShown] = useState(false)
  return (
    <div className="relative">
      <Input {...props} type={shown ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} className={cx('pr-12', className)} />
      <button
        type="button"
        onClick={() => setShown((v) => !v)}
        aria-label={shown ? 'Nascondi password' : 'Mostra password'}
        aria-pressed={shown}
        className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-neutral-500"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="size-5">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
          {shown && <path d="M3 3l18 18" />}
        </svg>
      </button>
    </div>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block min-w-0 space-y-1.5">
      {/* One line, so fields side by side stay aligned. */}
      <span className="block truncate text-xs font-semibold tracking-wider text-neutral-500 uppercase">
        {label}
        {hint && <span className="ml-1.5 font-normal tracking-normal text-neutral-400 normal-case">{hint}</span>}
      </span>
      {children}
    </label>
  )
}

export function Macros({ kcal, protein, carbs, fat }: { kcal: number; protein: number; carbs: number; fat: number }) {
  return (
    <span className="text-xs text-neutral-500">
      <b className="font-semibold text-neutral-800">{Math.round(kcal)} kcal</b> · P {protein} · C {carbs} · G {fat}
    </span>
  )
}

// Small segmented control, for short fixed lists (locations, units).
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-full bg-neutral-100 p-1 text-sm">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx('flex-1 rounded-full px-2 py-2 font-semibold transition', o.value === value ? 'bg-neutral-900 text-neutral-50' : 'text-neutral-500')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// Toggleable pills for multi-choice lists.
export function Chips({
  options,
  value,
  onChange,
  scroll,
  size = 'md',
  fill,
  children,
}: {
  options: { value: string; label: string }[]
  value: string[]
  onChange: (v: string[]) => void
  // One row that scrolls sideways (bleeding to the screen edges) instead of wrapping.
  scroll?: boolean
  // Small chips pack long lists (e.g. equipment) into fewer lines.
  size?: 'sm' | 'md'
  // Chips share the full width equally (one column each).
  fill?: boolean
  // Extra items at the end of the row (e.g. "+ Altro").
  children?: ReactNode
}) {
  return (
    <div
      className={
        fill
          ? 'grid auto-cols-fr grid-flow-col gap-2'
          : scroll
            ? '-mx-4 no-scrollbar flex gap-2 overflow-x-auto px-4 [&>*]:shrink-0 [&>*]:whitespace-nowrap'
            : size === 'sm'
              ? 'flex flex-wrap gap-1.5'
              : 'flex flex-wrap gap-2'
      }
    >
      {options.map((o) => {
        const on = value.includes(o.value)
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
            className={cx(
              'rounded-full border font-medium transition',
              size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-4 py-2 text-sm',
              on ? 'border-accent-600 bg-accent-600 text-white' : 'border-neutral-300 text-neutral-600',
            )}
          >
            {o.label}
          </button>
        )
      })}
      {children}
    </div>
  )
}

export function TextArea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      rows={2}
      className={cx(
        'w-full rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-base text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-accent-600',
        className,
      )}
      {...props}
    />
  )
}

// Big display number with a small uppercase caption: the app's main way to show a metric.
export function Metric({
  value,
  label,
  unit,
  tone,
  size = 'md',
}: {
  value: ReactNode
  label: string
  unit?: string
  tone?: 'accent' | 'warn'
  size?: 'md' | 'lg'
}) {
  return (
    <div>
      <p
        className={cx(
          'font-display leading-none font-extrabold tracking-tight',
          size === 'lg' ? 'text-6xl' : 'text-4xl',
          tone === 'accent' && 'text-accent-600',
          tone === 'warn' && 'text-amber-500',
        )}
      >
        {value}
        {unit && <span className="ml-1 text-lg font-bold text-neutral-500">{unit}</span>}
      </p>
      <p className="mt-1 text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">{label}</p>
    </div>
  )
}

// Circular progress for the day's hero (0–1+, turns amber past 100%).
export function Ring({ value, children, size = 176 }: { value: number; children?: ReactNode; size?: number }) {
  const r = 46
  const c = 2 * Math.PI * r
  const over = value > 1
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="7" className="stroke-neutral-100" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(1, value))}
          className={over ? 'stroke-amber-500' : 'stroke-accent-600'}
          style={{ transition: 'stroke-dashoffset 600ms ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  )
}

// Small uppercase section heading.
export function Kicker({ children }: { children: ReactNode }) {
  return <h2 className="text-xs font-semibold tracking-wider text-neutral-500 uppercase">{children}</h2>
}

// Centered spinner in the area's accent: the one way to show that something is loading.
export function Loading({ size = 'md', className }: { size?: 'sm' | 'md'; className?: string }) {
  const px = size === 'sm' ? 28 : 44
  return (
    <div role="status" className={cx('flex flex-1 items-center justify-center', size === 'md' ? 'min-h-[60dvh]' : 'min-h-24', className)}>
      <svg width={px} height={px} viewBox="0 0 44 44" className="loading-in" aria-hidden>
        <circle cx="22" cy="22" r="18" fill="none" strokeWidth="4" className="stroke-neutral-200" />
        <circle
          cx="22"
          cy="22"
          r="18"
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray="34 200"
          className="origin-center animate-spin stroke-accent-600 [animation-duration:0.8s]"
        />
      </svg>
      <span className="sr-only">Caricamento</span>
    </div>
  )
}
