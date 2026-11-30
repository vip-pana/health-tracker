import { intl, t } from '@/web/lib/i18n'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { WeekPicker, shortDate } from '@/web/components/WeekPicker'
import { MonthCalendar, SessionList } from '@/web/components/TrainingStats'
import type { ReactNode } from 'react'
import { addDays, addMonths, daysIn, mondayOf, monthEnd, monthOf } from '@/shared/nutrition'
import { todayISO } from '@/web/lib/diary'
import { muscleLabel, trainingStatsQuery, useTrainingStats } from '@/web/lib/training'
import { PillSelect, Ring, Skeleton, SkeletonGroup } from '@/web/components/ui'
import { prefetch } from '@/web/lib/query'

const w = t.training.stats

type View = 'settimana' | 'mese'
type Search = { v?: 'mese'; d?: string }

const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)

// The period on screen: a Monday–Sunday week, or a calendar month. `d` is any day inside it.
function period(search: Search) {
  const day = search.d ?? todayISO()
  if (search.v === 'mese') return { view: 'mese' as const, from: monthOf(day), to: monthEnd(day) }
  const monday = mondayOf(day)
  return { view: 'settimana' as const, from: monday, to: addDays(monday, 6) }
}

// The month before, cut to as many days as have gone by this month when it's the current one,
// so the comparison is like for like. Null for a month that hasn't started.
function previousMonth(from: string, to: string, today: string) {
  if (from > today) return null
  const prevFrom = addMonths(from, -1)
  const prevEnd = monthEnd(prevFrom)
  if (to <= today) return { from: prevFrom, to: prevEnd, soFar: null }
  const elapsed = daysIn(from, today)
  const prevTo = addDays(prevFrom, elapsed - 1) < prevEnd ? addDays(prevFrom, elapsed - 1) : prevEnd
  return { from: prevFrom, to: prevTo, soFar: elapsed }
}

// The month's calendar shows whole weeks, so its rows count the days of the months around it too.
const calendarRange = (from: string, to: string) => [mondayOf(from), addDays(mondayOf(to), 6)] as const

export const Route = createFileRoute('/allenamento/progressi')({
  validateSearch: (q: Record<string, unknown>): Search => ({ ...(q.v === 'mese' ? { v: 'mese' as const } : {}), ...(isDate(q.d) ? { d: q.d } : {}) }),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => {
    const { view, from, to } = period(deps)
    prefetch(trainingStatsQuery(from, to))
    const prev = view === 'mese' ? previousMonth(from, to, todayISO()) : null
    if (prev) prefetch(trainingStatsQuery(prev.from, prev.to))
    if (view === 'mese') prefetch(trainingStatsQuery(...calendarRange(from, to)))
  },
  component: Progress,
})

// Sets per muscle in a week: around 10–20 is the usual range to build muscle; the bar fills at 20.
const SETS_GOAL = 10
const SETS_FULL = 20

const monthName = new Intl.DateTimeFormat(intl, { month: 'long', year: 'numeric', timeZone: 'UTC' })
const monthOnly = new Intl.DateTimeFormat(intl, { month: 'long', timeZone: 'UTC' })
const atNoon = (date: string) => new Date(`${date}T12:00:00Z`)

// Minutes as "45 min", "18 h 48 min" from an hour up (a month adds up); `plain` for a change: "1 h 05".
function Duration({ min }: { min: number }) {
  const unit = 'ml-0.5 mr-1 font-sans text-xs font-semibold text-neutral-500 last:mr-0'
  if (min < 60)
    return (
      <>
        {min}
        <span className={unit}>min</span>
      </>
    )
  return (
    <>
      {Math.floor(min / 60)}
      <span className={unit}>h</span>
      {String(min % 60).padStart(2, '0')}
      <span className={unit}>min</span>
    </>
  )
}
const durationText = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`)

// Thousands always grouped: "8.100" (Italian leaves 4-digit numbers ungrouped by default).
const num = (n: number) => n.toLocaleString(intl, { useGrouping: 'always' })

/*
  A week or a month of training, answering three questions: did I train as planned (sessions of
  planned, time, kcal; a month also against the month before), what did I train (the week's sessions,
  or the month as a calendar; then sets per muscle against the weekly 10–20 range), did I get stronger
  (lifts where the period beat every earlier best).
*/
function Progress() {
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const { view, from, to } = period(search)
  const today = todayISO()
  const go = (next: Search) => navigate({ search: next, replace: true })

  const { data } = useTrainingStats(from, to)
  const prevRange = view === 'mese' ? previousMonth(from, to, today) : null
  const prev = useTrainingStats(prevRange?.from ?? from, prevRange?.to ?? to).data
  const month = view === 'mese'
  const calendar = useTrainingStats(...(month ? calendarRange(from, to) : ([from, to] as const))).data

  // A month shows sets per muscle as a weekly average over the days gone by, so the 10–20 range still applies.
  const weeks = month ? Math.max(1, daysIn(from, to < today ? to : today < from ? from : today) / 7) : 1
  const muscles = Object.entries(data?.setsPerMuscle ?? {})
    .map(([m, n]) => [m, Math.round(n / weeks)] as const)
    .sort((a, b) => b[1] - a[1])

  // The month before is worth comparing only with at least a week of planned workouts in it:
  // against an almost empty month every change is just "everything".
  const prevName = prevRange ? monthOnly.format(atNoon(prevRange.from)) : ''
  const prevReady = month && prevRange && prev && prev !== data
  const compare = prevReady && prev.sessions.length >= (data?.plannedPerWeek ?? 3)

  // A month's change on the month before: "+1 h 10", "−3,2 km"; nothing when equal.
  const delta = (now: number, before: number | undefined, fmt: (n: number) => string) => {
    if (!compare || before == null) return null
    const d = Math.round((now - before) * 10) / 10
    if (!d) return null
    return <span className={d > 0 ? 'text-accent-600' : 'text-neutral-500'}>{`${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}`}</span>
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h1>{w.title}</h1>
        <PillSelect<View>
          label={w.period}
          value={view}
          options={[
            { value: 'settimana', label: w.week },
            { value: 'mese', label: w.month },
          ]}
          onChange={(v) => go({ ...(v === 'mese' ? { v } : {}), d: from <= today && today <= to ? today : from })}
        />
      </div>
      {month ? (
        <div className="flex items-center justify-between">
          <button
            type="button"
            className="hit px-2 text-xl text-neutral-600"
            onClick={() => go({ v: 'mese', d: addMonths(from, -1) })}
            aria-label={w.prevMonth}
          >
            ‹
          </button>
          <p className="font-medium first-letter:uppercase">{monthName.format(atNoon(from))}</p>
          <button type="button" className="hit px-2 text-xl text-neutral-600" onClick={() => go({ v: 'mese', d: addMonths(from, 1) })} aria-label={w.nextMonth}>
            ›
          </button>
        </div>
      ) : (
        <WeekPicker monday={from} onChange={(d) => go({ d })} />
      )}
      {!data ? (
        <SkeletonGroup className="space-y-3">
          <Skeleton className="h-36 w-full rounded-3xl" />
          <Skeleton className={`w-full rounded-3xl ${month ? 'h-72' : 'h-40'}`} />
        </SkeletonGroup>
      ) : (
        <>
          {/* Did I train as planned? Time, kcal and km stacked beside the ring: a month's numbers are long. */}
          <div>
            <div className="flex items-center gap-4 rounded-3xl bg-neutral-50 p-4">
              <Ring value={data.planned ? data.sessions.length / data.planned : data.sessions.length ? 1 : 0} size={92} overOk>
                <p className="font-display text-3xl leading-none font-extrabold">
                  {data.sessions.length}
                  {data.planned ? <span className="text-xl text-neutral-500">/{data.planned}</span> : null}
                </p>
                <p className="mt-0.5 text-[11px] leading-tight font-semibold tracking-wider text-neutral-500 uppercase">{w.workouts}</p>
              </Ring>
              <dl className="min-w-0 flex-1 divide-y divide-neutral-200">
                <StatRow label={w.time} delta={delta(data.minutes, prev?.minutes, durationText)}>
                  <Duration min={data.minutes} />
                </StatRow>
                <StatRow label="kcal" delta={delta(data.kcal, prev?.kcal, num)}>
                  {data.kcal ? num(data.kcal) : '—'}
                </StatRow>
                {data.km > 0 && (
                  <StatRow label={w.distance} delta={delta(data.km, prev?.km, (n) => `${n.toLocaleString(intl)} km`)}>
                    {data.km.toLocaleString(intl)}
                    <span className="ml-0.5 font-sans text-xs font-semibold text-neutral-500">km</span>
                  </StatRow>
                )}
              </dl>
            </div>
            {prevReady && (
              <p className="mt-1.5 px-2 text-right text-[11px] text-neutral-500">
                {!compare
                  ? w.noCompare(prevName, prev.sessions.length)
                  : prevRange.soFar
                    ? w.vsMonthSoFar(prevName, Number(prevRange.to.slice(8)))
                    : w.vsMonth(prevName)}
              </p>
            )}
          </div>

          {month ? (
            /* How regular was I? The month as a calendar, one row per week. */
            <MonthCalendar
              from={from}
              to={to}
              today={today}
              sessions={calendar?.sessions ?? data.sessions}
              records={data.records}
              plannedPerWeek={data.plannedPerWeek}
              onWeek={(monday) => go({ d: monday })}
            />
          ) : (
            /* What did I do? One row per session, a tap opens it. */
            <div className="rounded-3xl bg-neutral-50 px-4 py-3">
              <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{w.sessionsTitle}</p>
              {data.sessions.length === 0 ? <p className="py-2 text-sm text-neutral-500">{w.noSessions}</p> : <SessionList sessions={data.sessions} />}
            </div>
          )}

          {/* What did I train? Sets per muscle against the usual weekly range. */}
          {muscles.length > 0 && (
            <div className="space-y-2 rounded-3xl bg-neutral-50 px-4 py-3">
              <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">
                {w.muscles}
                {month && <span className="font-semibold text-neutral-500"> · {w.perWeek}</span>}
              </p>
              <ul className="space-y-1.5">
                {muscles.map(([m, n]) => (
                  <li key={m} className="flex items-center gap-2 text-sm">
                    <span className="w-24 shrink-0 truncate text-neutral-600 first-letter:uppercase">{muscleLabel(m)}</span>
                    <span className="relative h-2 flex-1 rounded-full bg-neutral-200">
                      <span
                        className={`absolute inset-y-0 left-0 rounded-full ${n >= SETS_GOAL ? 'bg-accent-600' : 'bg-neutral-400'}`}
                        style={{ width: `${Math.min(100, (n / SETS_FULL) * 100)}%` }}
                      />
                      {/* Where the usual range starts. */}
                      <span className="absolute -inset-y-1 w-0.5 bg-neutral-500" style={{ left: `${(SETS_GOAL / SETS_FULL) * 100}%` }} />
                    </span>
                    <span className="w-6 shrink-0 text-right tabular-nums">{n}</span>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-neutral-500">{month ? w.musclesHintMonth(SETS_GOAL, SETS_FULL) : w.musclesHint(SETS_GOAL, SETS_FULL)}</p>
            </div>
          )}

          {/* Did I get stronger? Only the lifts that beat every earlier best in the period. */}
          {data.records.length > 0 && (
            <div className="rounded-3xl bg-neutral-50 px-4 py-3">
              <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">
                {w.records}
                {month && <span className="font-semibold text-neutral-500"> · {w.inMonth(data.records.length)}</span>}
              </p>
              <ul className="divide-y divide-neutral-200">
                {data.records.map((r) => (
                  <li key={r.exerciseId} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 truncate">🏆 {r.name}</span>
                    <span className="shrink-0 text-right">
                      <b className="font-semibold">
                        {r.reps} × {r.loadKg.toLocaleString(intl)} kg
                      </b>
                      {(month || r.previous) && (
                        <span className="block text-[11px] text-neutral-500">
                          {[month ? shortDate(r.date) : null, r.previous ? w.before(`${r.previous.reps} × ${r.previous.loadKg.toLocaleString(intl)} kg`) : null]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  )
}

// A metric of the summary: caption (and the change on the month before) left, the number right.
function StatRow({ label, delta, children }: { label: string; delta: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0">
      <dt>
        <span className="block text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">{label}</span>
        {delta && <span className="block text-[11px] font-semibold whitespace-nowrap tabular-nums">{delta}</span>}
      </dt>
      <dd className="font-display text-3xl leading-none font-extrabold tracking-tight whitespace-nowrap tabular-nums">{children}</dd>
    </div>
  )
}
