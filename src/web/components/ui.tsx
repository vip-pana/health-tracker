import { Fragment, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { t } from '@/web/lib/i18n'
import { IconChevronDown, IconMenuDots } from '@/web/components/icons'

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
        'w-full rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-base text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-accent-600 aria-invalid:border-red-600',
        className,
      )}
      {...props}
    />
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
      <b className="font-semibold text-neutral-800">{Math.round(kcal)} kcal</b> · <MacroLine protein={protein} carbs={carbs} fat={fat} />
    </span>
  )
}

// One fixed color per macro, wherever protein, carbs and fat appear (bars, dots, the P/C/G letters).
export const MACROS = ['protein', 'carbs', 'fat'] as const
export type Macro = (typeof MACROS)[number]
export const MACRO_BG: Record<Macro, string> = { protein: 'bg-protein', carbs: 'bg-carbs', fat: 'bg-fat' }
export const MACRO_TEXT: Record<Macro, string> = { protein: 'text-protein', carbs: 'text-carbs', fat: 'text-fat' }

// One macro against its target: name with its dot, "74 di 169 g" (amber when over) and a bar.
export function MacroBar({ label, color, value, target }: { label: string; color: string; value: number; target: number }) {
  const over = value > target
  return (
    <div className="min-w-0 space-y-1">
      <p className="flex items-center gap-1.5 truncate text-[11px] font-semibold text-neutral-500">
        <span className={`size-1.5 shrink-0 rounded-full ${color}`} />
        {label}
      </p>
      <p className="text-xs leading-none">
        <b className={over ? 'font-semibold text-amber-600' : 'font-semibold text-neutral-900'}>{Math.round(value)}</b>
        <span className="text-neutral-400">{t.nutrition.today.ofGrams(Math.round(target))}</span>
      </p>
      <div className="h-1.5 overflow-hidden rounded-full bg-neutral-200">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, (value / target) * 100)}%` }} />
      </div>
    </div>
  )
}

// "P 20 · C 40 · G 10": each letter (or `labels`, e.g. full names) in its macro's color.
export function MacroLine({
  labels = t.shell.macros,
  unit = '',
  strong,
  ...values
}: Record<Macro, number> & { labels?: Record<Macro, string>; unit?: string; strong?: boolean }) {
  return (
    <>
      {MACROS.map((m, i) => (
        <Fragment key={m}>
          {i > 0 && ' · '}
          <span className={`font-semibold ${MACRO_TEXT[m]}`}>{labels[m]}</span> {strong ? <b>{`${values[m]}${unit}`}</b> : `${values[m]}${unit}`}
        </Fragment>
      ))}
    </>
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
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx('flex-1 rounded-full px-2 py-2 font-semibold transition', o.value === value ? 'bg-neutral-900 text-neutral-50' : 'text-neutral-500')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/*
  A compact choice: a pill with the current option and a chevron, opening the app's own menu (not the
  native <select>, whose iOS wheel needs "Fine" to close). A tap on an option picks it and closes; a
  tap outside or Escape just closes. `up`: the menu opens above, left-aligned (a pill at the bottom of
  a card, where a menu below would cover the button or go under the bottom bar); otherwise below,
  right-aligned (a page header), or left-aligned with `left` (a pill at the left edge of a card). `icon` goes before the value, an option's `detail` (e.g. "~40′") at
  its right in the menu.
*/
export function PillSelect<T extends string | number>({
  value,
  options,
  onChange,
  label,
  icon,
  up,
  left,
  size = 'md',
}: {
  value: T
  options: { value: T; label: string; detail?: string }[]
  onChange: (v: T) => void
  label: string
  icon?: ReactNode
  up?: boolean
  left?: boolean
  size?: 'sm' | 'md'
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  const current = options.find((o) => o.value === value)
  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${current?.label ?? ''}`}
        onClick={() => setOpen(!open)}
        className={cx(
          'flex items-center rounded-full bg-neutral-100 font-semibold transition',
          size === 'sm' ? 'gap-1 py-1.5 pr-2.5 pl-2 text-[13px]' : 'gap-1.5 py-2 pr-3 pl-3.5 text-sm',
          open && 'ring-2 ring-neutral-900 ring-inset',
        )}
      >
        {icon && <span className="text-neutral-500 [&>svg]:size-4">{icon}</span>}
        {current?.label}
        <IconChevronDown className={cx('size-3.5 text-neutral-500 transition', open && 'rotate-180')} />
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label={label}
          className={cx(
            'absolute z-20 w-44 rounded-2xl bg-neutral-50 p-1.5 shadow-xl ring-1 ring-neutral-200',
            up ? 'bottom-full left-0 mb-2' : left ? 'top-full left-0 mt-2' : 'top-full right-0 mt-2',
          )}
        >
          {options.map((o) => (
            <li key={o.value} role="option" aria-selected={o.value === value}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  if (o.value !== value) onChange(o.value)
                }}
                className={cx(
                  'flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition active:bg-neutral-100',
                  o.value === value && 'bg-neutral-100',
                )}
              >
                <span className="flex-1">{o.label}</span>
                {o.detail && <span className="text-xs font-medium text-neutral-500 tabular-nums">{o.detail}</span>}
                <span className="w-3 font-extrabold text-accent-600" aria-hidden>
                  {o.value === value ? '✓' : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/*
  "⋯": a round button opening the app's menu of actions for one thing (below it, right-aligned, as
  PillSelect). A tap on an action runs it and closes; a tap outside or Escape just closes. Each action
  can have an icon and a line under it that says what it does, so a choice like "Modifica" and
  "Modifica con il coach" reads as two different ways and not as a text field to fill; `danger`
  actions (Elimina) are red and set apart at the bottom.
*/
// `triggerClassName`: the button's look when it sits inside other chrome (the chat's glass pill), instead of its own grey circle.
export function ActionMenu({
  label,
  items,
  triggerClassName,
}: {
  label: string
  items: { label: string; hint?: string; icon?: ReactNode; onSelect: () => void; danger?: boolean }[]
  triggerClassName?: string
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen(!open)}
        className={cx(
          triggerClassName ?? 'hit flex size-8 items-center justify-center rounded-full bg-neutral-100 text-neutral-600 transition',
          open && 'ring-2 ring-neutral-900 ring-inset',
        )}
      >
        <IconMenuDots className="size-4 rotate-90" />
      </button>
      {open && (
        <ul
          role="menu"
          aria-label={label}
          className="absolute top-full right-0 z-20 mt-2 w-60 rounded-2xl bg-neutral-50 p-1.5 shadow-xl ring-1 ring-neutral-200"
        >
          {items.map((item, i) => (
            // A destructive action comes last, under a line.
            <li key={item.label} role="none" className={cx(item.danger && !items[i - 1]?.danger && 'mt-1 border-t border-neutral-200 pt-1')}>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false)
                  item.onSelect()
                }}
                className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition active:bg-neutral-100"
              >
                {item.icon && <span className={cx('mt-0.5 shrink-0 [&>svg]:size-4', item.danger ? 'text-red-600' : 'text-accent-700')}>{item.icon}</span>}
                <span className="min-w-0">
                  <span className={cx('block text-sm font-semibold', item.danger ? 'text-red-600' : 'text-neutral-900')}>{item.label}</span>
                  {item.hint && <span className="block text-xs text-neutral-500">{item.hint}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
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

// Circular progress for the day's hero (0–1+, turns amber past 100%; `overOk`: past 100% is fine, e.g. more workouts than planned).
export function Ring({ value, children, size = 176, overOk }: { value: number; children?: ReactNode; size?: number; overOk?: boolean }) {
  const r = 46
  const c = 2 * Math.PI * r
  const over = value > 1 && !overOk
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

/*
  Skeletons: grey shapes where the page's content will appear, so the layout is there before the data
  and nothing jumps when it arrives. Pages whose shape is known (OneScreen, Pager cards) use them
  (OneScreen.tsx, Pager.tsx); the rest keep <Loading />.
*/
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx('animate-pulse rounded-full bg-neutral-100', className)} />
}

// Around a page's skeletons: announced as loading, and shown after a short delay (fast loads never flash it).
export function SkeletonGroup({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div role="status" className={cx('skeleton-in', className)}>
      {children}
      <span className="sr-only">{t.shell.loading}</span>
    </div>
  )
}

// Centered spinner in the area's accent: what loading looks like where the page's shape is not known.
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
      <span className="sr-only">{t.shell.loading}</span>
    </div>
  )
}

// A long list in a card: its first `limit` rows, then one row to open the rest in place (and close them
// again), so a card of many plans or programs never makes the page scroll through all of them.
// Hiding a single row saves nothing: the list folds only when at least two would go.
export function useShowMore<T>(rows: T[], limit = 3) {
  const [all, setAll] = useState(false)
  const folds = rows.length > limit + 1
  return { shown: all || !folds ? rows : rows.slice(0, limit), hidden: folds ? rows.length - limit : 0, all, toggle: () => setAll(!all) }
}

export function ShowMore({ hidden, all, feminine = false, onToggle }: { hidden: number; all: boolean; feminine?: boolean; onToggle: () => void }) {
  if (hidden <= 0) return null
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={all}
      className="hit flex w-full items-center justify-center gap-1 pt-2.5 text-xs font-semibold text-neutral-600"
    >
      {all ? t.common.showLess : t.common.showMore(hidden, feminine)}
      <IconChevronDown className={`size-3.5 transition-transform ${all ? 'rotate-180' : ''}`} />
    </button>
  )
}
