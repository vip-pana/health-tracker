import { intl, t } from '@/web/lib/i18n'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { ActivityIcon } from '@/web/components/icons'
import { Sheet } from '@/web/components/Sheet'
import { Button } from '@/web/components/ui'
import { shortDate } from '@/web/components/WeekPicker'
import { addDays, mondayOf } from '@/shared/nutrition'
import { formatDay } from '@/web/lib/diary'
import { sessionLabel, weekdayName, type TrainingStats } from '@/web/lib/training'

const w = t.training.stats

type StatsSession = TrainingStats['sessions'][number]
type StatsRecord = TrainingStats['records'][number]

// One row per session (the week's card, a day of the month), a tap opens it.
export function SessionList({ sessions }: { sessions: StatsSession[] }) {
  return (
    <ul className="divide-y divide-neutral-200">
      {sessions.map((s) => (
        <li key={s.id}>
          <Link to="/allenamento/sessione/$id" params={{ id: String(s.id) }} className="flex items-center gap-3 py-2.5 transition active:opacity-60">
            <ActivityIcon id={s.activity} className="size-6 shrink-0 text-accent-700" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-neutral-900">{sessionLabel(s)}</span>
              <span className="block truncate text-xs text-neutral-500 first-letter:uppercase">
                {[
                  formatDay(s.date),
                  s.durationMin ? `${Math.round(s.durationMin)}′` : null,
                  s.km ? `${s.km.toLocaleString(intl)} km` : null,
                  s.sets ? t.training.sets(s.sets) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
            {s.kcalEst ? <span className="shrink-0 text-xs text-neutral-500 tabular-nums">{Math.round(s.kcalEst)} kcal</span> : null}
            <span className="text-neutral-400" aria-hidden>
              ›
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

// Cardio: an activity logged afterwards, or a session with km and no sets with weights.
const isCardio = (s: StatsSession) => !!s.activity || (!s.sets && s.km > 0)

const weekRange = (monday: string) => `${shortDate(monday)} – ${shortDate(addDays(monday, 6))}`

/*
  The month as a calendar, one row per week (Monday first): weight days in the area color, cardio
  days in its dark tint, today ringed, days still to come dashed. On the right of each row, sessions
  done of those planned (the weekly count prorated to the row's days in the month); a tap opens that
  week. A day with sessions opens them in a sheet.
*/
export function MonthCalendar({
  from,
  to,
  today,
  sessions,
  records,
  plannedPerWeek,
  onWeek,
}: {
  from: string
  to: string
  today: string
  sessions: StatsSession[]
  records: StatsRecord[]
  plannedPerWeek: number | null
  onWeek: (monday: string) => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  const byDay = new Map<string, StatsSession[]>()
  for (const s of sessions) byDay.set(s.date, [...(byDay.get(s.date) ?? []), s])

  const rows: string[] = []
  for (let m = mondayOf(from); m <= to; m = addDays(m, 7)) rows.push(m)

  const daySessions = open ? (byDay.get(open) ?? []) : []
  const dayRecords = open ? records.filter((r) => r.date === open) : []

  return (
    <div className="rounded-3xl bg-neutral-50 px-4 py-3">
      <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">
        {w.consistency}
        <span className="font-semibold text-neutral-500"> · {w.tapDay}</span>
      </p>
      <div className="mt-2 grid grid-cols-[repeat(7,minmax(0,1fr))_2.75rem] items-center gap-1">
        {[1, 2, 3, 4, 5, 6, 7].map((n) => (
          <span key={n} className="text-center text-[10px] font-semibold text-neutral-400 uppercase">
            {weekdayName(n, 'narrow')}
          </span>
        ))}
        <span />
        {rows.map((monday) => {
          const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(monday, i))
          const inMonth = days.filter((d) => d >= from && d <= to)
          const done = inMonth.reduce((n, d) => n + (byDay.get(d)?.length ?? 0), 0)
          const planned = plannedPerWeek == null ? null : Math.round((plannedPerWeek * inMonth.length) / 7)
          const started = inMonth[0]! <= today
          return [
            ...days.map((d) => {
              const list = byDay.get(d)
              const out = d < from || d > to
              const tone = out
                ? 'text-neutral-300'
                : list
                  ? list.some((s) => !isCardio(s))
                    ? 'bg-accent-600 text-white'
                    : 'bg-accent-200 text-accent-700'
                  : d > today
                    ? 'border border-dashed border-neutral-200 text-neutral-400'
                    : 'bg-neutral-100 text-neutral-500'
              const cell = `flex h-9 items-center justify-center rounded-xl text-xs font-semibold tabular-nums ${tone} ${d === today ? 'ring-2 ring-neutral-900 ring-offset-1 ring-offset-neutral-50' : ''}`
              const day = Number(d.slice(8))
              return list && !out ? (
                <button key={d} type="button" className={`${cell} transition active:scale-95`} onClick={() => setOpen(d)} aria-label={formatDay(d)}>
                  {day}
                </button>
              ) : (
                <span key={d} className={cell} aria-hidden={out}>
                  {day}
                </span>
              )
            }),
            started ? (
              <button
                key={`w${monday}`}
                type="button"
                className="flex h-9 flex-col items-end justify-center gap-1 rounded-lg transition active:opacity-60"
                onClick={() => onWeek(monday)}
                aria-label={w.weekRow(weekRange(monday), done, planned ?? done)}
              >
                <span className="text-xs leading-none font-bold tabular-nums">
                  {done}
                  {planned ? <span className="font-medium text-neutral-500">/{planned}</span> : null}
                </span>
                <Dots done={done} planned={planned ?? done} />
              </button>
            ) : (
              <span key={`w${monday}`} className="text-right text-xs text-neutral-400">
                –
              </span>
            ),
          ]
        })}
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500">
        <span className="flex items-center gap-1">
          <span className="size-2.5 rounded-sm bg-accent-600" />
          {w.weights}
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2.5 rounded-sm bg-accent-200" />
          {w.cardio}
        </span>
        <span>{w.weekRowHint}</span>
      </p>

      {open && (
        <Sheet title={formatDay(open)} onClose={() => setOpen(null)}>
          <SessionList sessions={daySessions} />
          {dayRecords.map((r) => (
            <p key={r.exerciseId} className="rounded-2xl bg-accent-100 px-3 py-2.5 text-xs font-semibold text-accent-700">
              🏆 {w.record(`${r.name} ${r.reps} × ${r.loadKg.toLocaleString(intl)} kg`)}
            </p>
          ))}
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => {
              const monday = mondayOf(open)
              setOpen(null)
              onWeek(monday)
            }}
          >
            {w.seeWeek(weekRange(mondayOf(open)))}
          </Button>
        </Sheet>
      )}
    </div>
  )
}

// One square per planned session, filled for those done (more squares when beyond the plan, at most 7).
function Dots({ done, planned }: { done: number; planned: number }) {
  const n = Math.min(7, Math.max(done, planned))
  if (!n) return null
  return (
    <span className="flex gap-0.5" aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={`size-1.5 rounded-[2px] ${i < done ? 'bg-accent-600' : 'bg-neutral-200'}`} />
      ))}
    </span>
  )
}
