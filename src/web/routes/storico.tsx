import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { Arrow, CenterHeader, OneScreen, Row, Rows } from '@/web/components/OneScreen'
import { MACROS as MACRO_KEYS, MACRO_BG, Ring } from '@/web/components/ui'
import { shortDate } from '@/web/components/WeekPicker'
import { addDays, mondayOf } from '@/shared/nutrition'
import { onTarget } from '@/shared/stats'
import { todayISO } from '@/web/lib/diary'
import { historyQuery, useHistory } from '@/web/lib/history'
import { WEEKDAYS_SHORT } from '@/web/lib/plans'
import { prefetch } from '@/web/lib/query'
import { t } from '@/web/lib/i18n'

export const Route = createFileRoute('/storico')({
  loader: () => {
    const monday = mondayOf(todayISO())
    prefetch(historyQuery(monday, addDays(monday, 6)))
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

// One week of kcal vs target, laid out like Oggi: summary card, then a row per day (tap = that day's diary).
function History() {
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
    <OneScreen>
      <CenterHeader
        title={thisWeek ? t.nutrition.history.week : t.nutrition.history.title}
        subtitle={`${shortDate(monday)} – ${shortDate(sunday)}`}
        left={<Arrow dir="prev" label={t.nutrition.history.prevWeek} onClick={() => setMonday(addDays(monday, -7))} />}
        right={<Arrow dir="next" label={t.nutrition.history.nextWeek} onClick={() => setMonday(addDays(monday, 7))} />}
      />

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
    </OneScreen>
  )
}
