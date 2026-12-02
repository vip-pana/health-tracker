import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { Arrow, Row, Rows } from '@/web/components/OneScreen'
import { Pager, Screen } from '@/web/components/Pager'
import { MACROS as MACRO_KEYS, MACRO_BG, Ring, Skeleton } from '@/web/components/ui'
import { shortDate } from '@/web/components/WeekPicker'
import { addDays, mondayOf, weekdayOf } from '@/shared/nutrition'
import { onTarget } from '@/shared/stats'
import { todayISO } from '@/web/lib/diary'
import { historyQuery, insightsQuery, useHistory, useInsights, type Insights } from '@/web/lib/history'
import { WEEKDAYS_SHORT } from '@/web/lib/plans'
import { prefetch } from '@/web/lib/query'
import { t } from '@/web/lib/i18n'

export const Route = createFileRoute('/storico')({
  loader: () => {
    const monday = mondayOf(todayISO())
    prefetch(historyQuery(monday, addDays(monday, 6)))
    prefetch(insightsQuery())
  },
  component: History,
})

// kcal per gram: where the day's energy came from, in the macros' colors (as on Oggi).
const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 }
const MACROS = MACRO_KEYS.map((key) => ({ key, color: MACRO_BG[key], kcal: KCAL_PER_G[key] }))

function macroShares(d: { protein: number; carbs: number; fat: number }) {
  const parts = MACROS.map((m) => ({ color: m.color, kcal: d[m.key] * m.kcal }))
  const total = parts.reduce((s, p) => s + p.kcal, 0) || 1
  return parts.map((p) => ({ color: p.color, share: p.kcal / total }))
}

/*
  Storico, as the training Statistiche: swipeable cards. The week (kcal vs target, a row per day, tap =
  that day's diary), then the last 4 weeks in three answers: weekends vs weekdays, which meal leaves
  the plan, on how many days protein was reached.
*/
function History() {
  return (
    <Screen title={t.nutrition.history.title}>
      <Pager
        pages={[
          { key: 'week', label: h.tabs.week, content: <WeekPage /> },
          { key: 'weekend', label: h.tabs.weekend, content: <WeekendCard /> },
          { key: 'meals', label: h.tabs.meals, content: <MealsCard /> },
          { key: 'protein', label: h.tabs.protein, content: <ProteinCard /> },
        ]}
      />
    </Screen>
  )
}

// One week of kcal vs target, laid out like Oggi: summary card, then a row per day (tap = that day's diary).
function WeekPage() {
  const navigate = useNavigate()
  const [monday, setMonday] = useState(() => mondayOf(todayISO()))
  const sunday = addDays(monday, 6)
  const today = todayISO()
  const { data } = useHistory(monday, sunday)
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i))
  const byDate = new Map((data ?? []).map((d) => [d.date, d]))
  // Today is still in progress: it does not count towards adherence yet.
  const logged = (data ?? []).filter((d) => d.kcalTarget && d.date < today)
  const hits = logged.filter((d) => onTarget(d.kcal, d.kcalTarget!)).length
  const avg = data?.length ? Math.round(data.reduce((s, d) => s + d.kcal, 0) / data.length) : null
  const targets = (data ?? []).filter((d) => d.kcalTarget)
  const avgTarget = targets.length ? Math.round(targets.reduce((s, d) => s + d.kcalTarget!, 0) / targets.length) : null
  const thisWeek = monday === mondayOf(today)

  return (
    <div className="flex h-full flex-col gap-3 short:gap-2">
      {/* The week's own arrows: the page title (Storico) is above the cards. */}
      <div className="flex shrink-0 items-center justify-between">
        <Arrow dir="prev" label={t.nutrition.history.prevWeek} onClick={() => setMonday(addDays(monday, -7))} />
        <p className="text-center text-sm">
          <b className="font-semibold text-neutral-900">{thisWeek ? t.nutrition.history.week : t.nutrition.history.title}</b>{' '}
          <span className="text-neutral-500">
            {shortDate(monday)} – {shortDate(sunday)}
          </span>
        </p>
        <Arrow dir="next" label={t.nutrition.history.nextWeek} onClick={() => setMonday(addDays(monday, 7))} />
      </div>
      <div className="flex shrink-0 items-center gap-4 rounded-3xl bg-neutral-50 p-4">
        <Ring value={logged.length ? hits / logged.length : 0} size={92}>
          <p className="font-display text-3xl leading-none font-extrabold">{logged.length ? `${hits}/${logged.length}` : '—'}</p>
          <p className="mt-0.5 text-[9px] leading-tight font-semibold tracking-wider text-neutral-500 uppercase">
            {t.nutrition.history.days}
            <br />
            {t.nutrition.history.onTarget}
          </p>
        </Ring>
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">{t.nutrition.history.dailyAverage}</p>
            <p className="text-sm text-neutral-500">
              <b className="font-display text-3xl leading-none font-extrabold text-neutral-900">{avg ?? '—'}</b> kcal
            </p>
          </div>
          {avgTarget && (
            <p className="text-xs text-neutral-500">
              {t.nutrition.target} <b className="font-semibold text-neutral-800">{avgTarget} kcal</b>
            </p>
          )}
          <p className="text-[11px] text-neutral-400">{t.nutrition.history.note}</p>
          <p className="flex flex-wrap gap-x-3 text-[11px] text-neutral-500">
            {MACROS.map((m) => (
              <span key={m.key} className="flex items-center gap-1">
                <span className={`size-1.5 rounded-full ${m.color}`} />
                {t.nutrition.macros[m.key]}
              </span>
            ))}
          </p>
        </div>
      </div>

      <Rows count={7}>
        {days.map((date, i) => {
          const d = byDate.get(date)
          const ok = d?.kcalTarget && date < today ? onTarget(d.kcal, d.kcalTarget) : null
          const scale = Math.max(d?.kcal ?? 0, d?.kcalTarget ?? 0) * 1.1 || 1
          return (
            <Row
              key={date}
              link
              title={WEEKDAYS_SHORT[i]!}
              mark={date === today ? t.common.today : undefined}
              dim={date > today}
              detail={
                d ? (
                  // The day's kcal as a bar split by where they came from (protein, carbs, fat), the target as a tick.
                  <span className="relative mt-1.5 block h-1.5 rounded-full bg-neutral-200 short:mt-0 short:w-full">
                    <span
                      className="absolute inset-y-0 left-0 flex overflow-hidden rounded-full"
                      style={{ width: `${Math.min(100, (d.kcal / scale) * 100)}%` }}
                    >
                      {macroShares(d).map((m) => (
                        <span key={m.color} className={`h-full ${m.color}`} style={{ width: `${m.share * 100}%` }} />
                      ))}
                    </span>
                    {d.kcalTarget && <span className="absolute -inset-y-1 w-0.5 bg-neutral-800" style={{ left: `${(d.kcalTarget / scale) * 100}%` }} />}
                  </span>
                ) : date > today ? (
                  shortDate(date)
                ) : (
                  `${shortDate(date)} · ${t.nutrition.history.nothingLogged}`
                )
              }
              value={
                d ? (
                  <span className="shrink-0 text-sm font-semibold tabular-nums">
                    {ok === true && <span className="text-accent-700">✓ </span>}
                    <span className={ok === false ? 'text-amber-600' : ''}>{Math.round(d.kcal)}</span>
                    {d.kcalTarget && <span className="text-xs font-normal text-neutral-400"> / {Math.round(d.kcalTarget)}</span>}
                  </span>
                ) : undefined
              }
              onClick={() => navigate({ to: '/alimentazione', search: date === today ? {} : { d: date } })}
            />
          )
        })}
      </Rows>
    </div>
  )
}

const h = t.nutrition.history
const cardClass = 'flex h-full flex-col gap-3 rounded-3xl bg-neutral-50 p-5 short:gap-2 short:p-4'

/*
  A card of the last 4 weeks: the window (and how many complete days are in it) on top, then one
  sentence with the number that matters (amber when there is something to change), then the detail.
  Under a week of complete days it only says what is needed.
*/
function InsightCard({ render }: { render: (i: Insights) => ReactNode }) {
  const { data } = useInsights()
  if (!data) return <Skeleton className="h-full w-full rounded-3xl" />
  return (
    <div className={cardClass}>
      <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{h.last4(data.completeDays)}</p>
      {data.completeDays < 7 ? <p className="text-sm text-neutral-600">{h.fewDays}</p> : render(data)}
      <p className="mt-auto text-[11px] text-neutral-400">{h.completeNote}</p>
    </div>
  )
}

const say = 'font-display text-3xl leading-tight font-extrabold uppercase short:text-2xl'

function WeekendCard() {
  return (
    <InsightCard
      render={(i) => {
        const w = h.weekend
        if (i.weekdays.kcal === null || i.weekend.kcal === null) return <p className="text-sm text-neutral-600">{w.none}</p>
        const diff = i.weekend.kcal - i.weekdays.kcal
        const target = i.kcalTarget
        // Worth acting on past 10% of the target (or 150 kcal without one).
        const big = Math.abs(diff) > (target ? target * 0.1 : 150)
        const scale = Math.max(i.weekend.kcal, i.weekdays.kcal, target ?? 0) * 1.1
        const bar = (label: string, kcal: number, days: number, color: string) => (
          <div className="space-y-1">
            <p className="flex items-baseline justify-between text-xs">
              <span className="font-semibold text-neutral-700">{label}</span>
              <span className="text-neutral-500">{w.days(days)}</span>
            </p>
            <div className="relative h-3 rounded-full bg-neutral-200">
              <div className={`h-full rounded-full ${color}`} style={{ width: `${(kcal / scale) * 100}%` }} />
              {target && <span className="absolute -inset-y-1 w-0.5 bg-neutral-800" style={{ left: `${(target / scale) * 100}%` }} />}
            </div>
            <p className="text-sm text-neutral-500">
              <b className="font-display text-2xl leading-none font-extrabold text-neutral-900 tabular-nums">{kcal}</b> kcal
            </p>
          </div>
        )
        return (
          <>
            {Math.abs(diff) < 100 ? (
              <p className={say}>{w.same}</p>
            ) : (
              <p className={say}>
                {w.moreSay} <span className={big ? 'text-amber-600' : ''}>{diff > 0 ? w.more(diff) : w.less(-diff)}</span> {w.perDay}
              </p>
            )}
            <div className="space-y-3">
              {bar(w.weekdays, i.weekdays.kcal, i.weekdays.days, 'bg-accent-600')}
              {bar(w.weekend, i.weekend.kcal, i.weekend.days, big && diff > 0 ? 'bg-amber-500' : 'bg-accent-600')}
            </div>
            {target && <p className="text-xs text-neutral-500">{w.target(target)}</p>}
          </>
        )
      }}
    />
  )
}

function MealsCard() {
  return (
    <InsightCard
      render={(i) => {
        const m = h.meals
        if (!i.hasPlan) return <p className="text-sm text-neutral-600">{m.noPlan}</p>
        const total = i.completeDays
        // The meal that leaves the plan most (off plan or skipped), if any does often.
        const worst = [...i.meals].sort((a, b) => b.off + b.skipped - (a.off + a.skipped))[0]
        const often = worst && (worst.off + worst.skipped) / total >= 0.2
        return (
          <>
            {often ? (
              worst.skipped > worst.off ? (
                <p className={say}>
                  {m.skipSay} {m.the[worst.slot].toLowerCase()} <span className="text-amber-600">{m.times(worst.skipped, total)}</span>
                </p>
              ) : (
                <p className={say}>
                  {m.the[worst.slot]} {m.offSay} <span className="text-amber-600">{m.times(worst.off, total)}</span>
                </p>
              )
            ) : (
              <p className={say}>{m.onPlan}</p>
            )}
            <ul className="space-y-2.5">
              {i.meals.map((r) => (
                <li key={r.slot} className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-2 text-xs">
                  <span className={`font-semibold ${often && r.slot === worst.slot ? 'text-neutral-900' : 'text-neutral-600'}`}>{t.labels.slots[r.slot]}</span>
                  <span className="flex h-3 overflow-hidden rounded-full bg-neutral-200">
                    <span className="h-full bg-accent-600" style={{ width: `${(r.plan / total) * 100}%` }} />
                    <span
                      className={`h-full ${often && r.slot === worst.slot ? 'bg-amber-500' : 'bg-accent-200'}`}
                      style={{ width: `${(r.off / total) * 100}%` }}
                    />
                    <span className="h-full bg-neutral-400" style={{ width: `${(r.skipped / total) * 100}%` }} />
                  </span>
                  <span className="text-right text-neutral-500 tabular-nums">{Math.round((r.plan / total) * 100)}%</span>
                </li>
              ))}
            </ul>
            <p className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-neutral-500">
              {(
                [
                  ['bg-accent-600', m.plan],
                  ['bg-accent-200', m.off],
                  ['bg-neutral-400', m.skipped],
                ] as const
              ).map(([color, label]) => (
                <span key={label} className="flex items-center gap-1">
                  <span className={`size-2 rounded-sm ${color}`} />
                  {label}
                </span>
              ))}
            </p>
          </>
        )
      }}
    />
  )
}

function ProteinCard() {
  return (
    <InsightCard
      render={(i) => {
        const p = h.protein
        if (i.protein.target === null || i.protein.average === null) return <p className="text-sm text-neutral-600">{p.noTarget}</p>
        const low = i.protein.reached / i.completeDays < 0.5
        const weeks = [0, 1, 2, 3].map((w) => i.protein.days.slice(w * 7, w * 7 + 7))
        return (
          <>
            <p className={say}>
              {p.reached} <span className={low ? 'text-amber-600' : ''}>{p.days(i.protein.reached, i.completeDays)}</span>
            </p>
            <p className="text-sm text-neutral-600">{p.average(i.protein.average, Math.round(i.protein.target))}</p>
            <div className="space-y-1.5">
              {/* The weekday of each column (the window does not start on a Monday). */}
              <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-semibold text-neutral-400 uppercase">
                {weeks[0]!.map((d) => (
                  <span key={d.date}>{WEEKDAYS_SHORT[weekdayOf(d.date) - 1]!.replace('.', '')}</span>
                ))}
              </div>
              {weeks.map((week) => (
                <div key={week[0]!.date} className="grid grid-cols-7 gap-1.5">
                  {week.map((d) => (
                    <span
                      key={d.date}
                      title={d.date}
                      className={`h-6 rounded-md ${
                        d.state === 'reached' ? 'bg-protein' : d.state === 'missed' ? 'bg-neutral-200' : 'border border-dashed border-neutral-300'
                      }`}
                    />
                  ))}
                </div>
              ))}
            </div>
            <p className="text-[11px] text-neutral-500">{p.legend}</p>
          </>
        )
      }}
    />
  )
}
