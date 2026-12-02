import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { durationOf } from '@/shared/duration'
import { daysIn } from '@/shared/nutrition'
import { todayISO } from '@/web/lib/diary'
import { intl, t } from '@/web/lib/i18n'
import { Sheet } from './Sheet'

const d = t.duration

// "26 gennaio" (with the year when it is not this one).
export function dayMonth(date: string) {
  const sameYear = date.slice(0, 4) === todayISO().slice(0, 4)
  return new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC' }).format(
    new Date(`${date}T12:00:00Z`),
  )
}

// "oggi", "domani" or the weekday ("domenica" / "on Sunday") of a day in the coming week.
function dayWord(date: string, daysLeft: number) {
  if (daysLeft === 0) return d.today
  if (daysLeft === 1) return d.tomorrow
  return d.onDay(new Intl.DateTimeFormat(intl, { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`)))
}

// "dal 2 marzo al 12 aprile": when an earlier program or plan was in use, if the app knows.
export const usedRange = (since?: string | null, until?: string | null) => (since && until ? d.usedFromTo(dayMonth(since), dayMonth(until)) : null)

type Actions = { onExtend: () => void; onSetWeeks: () => void; coachText: string; busy?: boolean }

/*
  The active program's or plan's time: "Settimana 5 di 8 · fino al 26 gennaio" with a bar and how long
  is left. Once over, an amber notice that it is time to change it, with "+2 settimane" and "Chiedi al
  coach" where `actions` are given (the overview cards; the list cards are links, they only say it).
  Without a length: since when it is active and "Imposta la durata".
*/
export function ActiveDuration({ since, weeks, feminine, actions }: { since?: string | null; weeks?: number | null; feminine: boolean; actions?: Actions }) {
  const today = todayISO()
  const time = durationOf(since, weeks, today)
  if (!time) {
    if (!since) return null
    return (
      <div className="space-y-1 text-xs">
        <p className="flex items-baseline justify-between gap-3">
          <b className="font-semibold text-neutral-900">{d.since(dayMonth(since), feminine)}</b>
          <span className="text-neutral-500">{d.weeks(Math.floor((daysIn(since, today) - 1) / 7) + 1)}</span>
        </p>
        <p className="text-neutral-500">
          {d.noEnd}{' '}
          {actions && (
            <button type="button" className="hit font-semibold text-accent-700" onClick={actions.onSetWeeks}>
              {d.setWeeks} ›
            </button>
          )}
        </p>
      </div>
    )
  }
  const left = time.daysLeft + 1
  return (
    <div className="space-y-1.5 text-xs">
      <p className="flex items-baseline justify-between gap-3">
        {time.over ? (
          <b className="font-semibold text-amber-600">{d.endedOn(dayMonth(time.end), feminine)}</b>
        ) : (
          <b className="font-semibold text-neutral-900">{d.weekOf(time.week, time.weeks)}</b>
        )}
        <span className="text-neutral-500">{time.over ? d.pastWeek(time.week, time.weeks) : d.until(dayMonth(time.end))}</span>
      </p>
      <div className="h-1.5 overflow-hidden rounded-full bg-neutral-200">
        <div
          className={`h-full rounded-full ${time.over ? 'bg-amber-500' : 'bg-accent-600'}`}
          style={{ width: `${Math.min(100, ((time.weeks * 7 - left) / (time.weeks * 7)) * 100)}%` }}
        />
      </div>
      {time.over ? (
        actions ? (
          <div className="space-y-2 rounded-2xl bg-amber-100 p-3 text-amber-900">
            <p>{d.change(feminine)}</p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={actions.busy}
                onClick={actions.onExtend}
                className="flex-1 rounded-full bg-neutral-50 py-2 text-[11px] font-bold tracking-wide text-neutral-900 uppercase"
              >
                {d.extend}
              </button>
              <Link
                to="/coach/chat"
                search={{ testo: actions.coachText }}
                className="flex-[1.4] rounded-full bg-neutral-900 py-2 text-center text-[11px] font-bold tracking-wide text-neutral-50 uppercase"
              >
                {d.askCoach}
              </Link>
            </div>
          </div>
        ) : (
          <p className="font-semibold text-amber-600">{d.changeShort(feminine)}</p>
        )
      ) : (
        <p className="text-neutral-500">{time.lastWeek ? d.endsOn(dayWord(time.end, time.daysLeft), feminine) : d.left(time.weeks - time.week, feminine)}</p>
      )}
    </div>
  )
}

// On Oggi, only in the last week or once over: one line that opens the program or plan.
export function DurationNotice({
  since,
  weeks,
  feminine,
  link,
}: {
  since?: string | null
  weeks?: number | null
  feminine: boolean
  link: (children: ReactNode, className: string) => ReactNode
}) {
  const time = durationOf(since, weeks, todayISO())
  if (!time || !(time.over || time.lastWeek)) return null
  return link(
    <>
      <span className="size-1.5 shrink-0 rounded-full bg-amber-500" />
      <span className="min-w-0 flex-1">{d.notice(feminine, time.over, dayWord(time.end, time.daysLeft))}</span>
      <span className="shrink-0 text-neutral-400">›</span>
    </>,
    'flex shrink-0 items-center gap-2 rounded-2xl bg-amber-100 px-3.5 py-2 text-xs font-semibold text-amber-900',
  )
}

const WEEK_CHOICES = [4, 6, 8, 10, 12]

// "Imposta la durata": how many weeks, from when it became active.
export function WeeksSheet({
  current,
  feminine,
  onPick,
  onClose,
}: {
  current?: number | null
  feminine: boolean
  onPick: (weeks: number) => void
  onClose: () => void
}) {
  return (
    <Sheet title={d.setWeeks} onClose={onClose}>
      <p className="text-sm text-neutral-500">{d.setWeeksIntro(feminine)}</p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {WEEK_CHOICES.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onPick(n)}
            className={`rounded-2xl py-3 text-sm font-semibold ${n === current ? 'bg-accent-600 text-white' : 'bg-neutral-100 text-neutral-900'}`}
          >
            {d.weeks(n)}
          </button>
        ))}
      </div>
    </Sheet>
  )
}
