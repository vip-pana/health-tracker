import type { ReactNode } from 'react'
import { Skeleton, SkeletonGroup } from './ui'

/*
  The pattern of Alimentazione → Oggi, shared with Piano and Storico: one screen with no vertical
  scroll (same height as Screen in Pager.tsx), a centred title, a summary card, then compact rows
  that share the height left; a row opens its detail in a Sheet.
*/
export function OneScreen({ children }: { children: ReactNode }) {
  return <section className="flex h-[calc(100dvh-max(0.75rem,env(safe-area-inset-top))-11.5rem-2px)] min-h-[26rem] flex-col gap-3">{children}</section>
}

// Centred title and subtitle, with a slot on each side (‹ › arrows, or a button).
export function CenterHeader({ title, subtitle, left, right }: { title: ReactNode; subtitle?: ReactNode; left?: ReactNode; right?: ReactNode }) {
  return (
    <header className="grid shrink-0 grid-cols-[3rem_1fr_3rem] items-center">
      <div className="justify-self-start">{left}</div>
      <div className="min-w-0 text-center">
        <h1 className="truncate text-4xl short:text-3xl">{title}</h1>
        {subtitle && <p className="truncate text-sm text-neutral-500 first-letter:uppercase">{subtitle}</p>}
      </div>
      <div className="justify-self-end">{right}</div>
    </header>
  )
}

export function Arrow({ dir, label, onClick }: { dir: 'prev' | 'next'; label: string; onClick: () => void }) {
  return (
    <button type="button" className="px-2 py-1 text-xl text-neutral-400" onClick={onClick} aria-label={label}>
      {dir === 'prev' ? '‹' : '›'}
    </button>
  )
}

// The rows under the summary card: they split the height left (one per item, `count` of them).
export function Rows({ count, children }: { count: number; children: ReactNode }) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 short:gap-1.5" style={{ gridTemplateRows: `repeat(${count}, minmax(0, 1fr))` }}>
      {children}
    </div>
  )
}

/*
  One compact row: display-font title, a one-line detail, a value on the right and a chevron. Two
  lines on tall screens, one on short ones (`short:`). `mark` adds the accent ring and a small label
  (e.g. "Adesso", "Oggi"); `children` is for the Sheet the row opens.
*/
export function Row({
  title,
  detail,
  value,
  mark,
  dim,
  link,
  wrap,
  onClick,
  children,
}: {
  title: ReactNode
  detail?: ReactNode
  value?: ReactNode
  mark?: string
  dim?: boolean
  // The row goes to another page instead of opening a sheet.
  link?: boolean
  // The detail may take two lines (names that must not be cut); short screens keep one.
  wrap?: boolean
  onClick: () => void
  children?: ReactNode
}) {
  return (
    // Pressed: the row sinks a little, so the tap is acknowledged before the sheet or page shows up.
    <div
      className={
        mark
          ? 'flex min-w-0 rounded-2xl bg-neutral-50 ring-1 ring-accent-600/60 transition-transform duration-100 [container:row/size] has-[>button:active]:scale-[0.98]'
          : 'flex min-w-0 rounded-2xl bg-neutral-50 transition-transform duration-100 [container:row/size] has-[>button:active]:scale-[0.98]'
      }
    >
      <button
        type="button"
        aria-haspopup={link ? undefined : 'dialog'}
        className="flex w-full min-w-0 items-center gap-3 px-3.5 py-2 text-left"
        onClick={onClick}
      >
        <span className="min-w-0 flex-1 short:flex short:items-baseline short:gap-2 cramped:flex cramped:items-baseline cramped:gap-2">
          <span
            className={
              dim
                ? 'block shrink-0 font-display text-xl leading-none font-extrabold text-neutral-400 uppercase short:text-lg cramped:text-lg'
                : 'block shrink-0 font-display text-xl leading-none font-extrabold uppercase short:text-lg cramped:text-lg'
            }
          >
            {title}
            {mark && (
              <span className="ml-2 align-middle font-sans text-[10px] font-bold tracking-wider text-accent-700 uppercase short:hidden cramped:hidden">
                {mark}
              </span>
            )}
          </span>
          {detail && (
            <span
              className={`mt-1 block text-xs text-neutral-500 short:mt-0 short:min-w-0 short:flex-1 cramped:mt-0 cramped:min-w-0 cramped:flex-1 ${wrap ? 'line-clamp-2 short:line-clamp-1 cramped:line-clamp-1' : 'truncate'}`}
            >
              {detail}
            </span>
          )}
        </span>
        {value}
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-5 shrink-0 text-neutral-400"
        >
          <path d="m9 6 6 6-6 6" />
        </svg>
      </button>
      {children}
    </div>
  )
}

// Loading shape of the summary card + rows below a CenterHeader (Oggi, Piano): same sizes as the real ones.
export function OneScreenSkeleton({ rows }: { rows: number }) {
  return (
    <SkeletonGroup className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex shrink-0 items-center gap-4 rounded-3xl bg-neutral-50 p-4">
        <Skeleton className="size-[92px] shrink-0" />
        <div className="min-w-0 flex-1 space-y-3">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-6 w-full" />
        </div>
      </div>
      <Rows count={rows}>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex min-w-0 flex-col justify-center gap-2 rounded-2xl bg-neutral-50 px-3.5 py-2 short:flex-row short:items-center">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-44 max-w-full" />
          </div>
        ))}
      </Rows>
    </SkeletonGroup>
  )
}
