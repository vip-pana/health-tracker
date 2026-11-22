import { intl, t } from '@/web/lib/i18n'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { WeekPicker } from '@/web/components/WeekPicker'
import { addDays, mondayOf } from '@/shared/nutrition'
import { formatDay, todayISO } from '@/web/lib/diary'
import { muscleLabel, sessionLabel, trainingStatsQuery, useTrainingStats } from '@/web/lib/training'
import { Metric, Ring, Skeleton, SkeletonGroup } from '@/web/components/ui'
import { activityOf } from '@/shared/training'
import { prefetch } from '@/web/lib/query'

const w = t.training.stats

export const Route = createFileRoute('/allenamento/progressi')({
  loader: () => {
    const monday = mondayOf(todayISO())
    prefetch(trainingStatsQuery(monday, addDays(monday, 6)))
  },
  component: Progress,
})

// Sets per muscle in a week: around 10–20 is the usual range to build muscle; the bar fills at 20.
const SETS_GOAL = 10
const SETS_FULL = 20

/*
  A week of training, answering three questions: did I train as planned (sessions of planned, time,
  kcal), what did I train (sessions, then sets per muscle against the 10–20 range), did I get stronger
  (lifts where this week beat every earlier best).
*/
function Progress() {
  const [monday, setMonday] = useState(() => mondayOf(todayISO()))
  const { data } = useTrainingStats(monday, addDays(monday, 6))
  const muscles = Object.entries(data?.setsPerMuscle ?? {}).sort((a, b) => b[1] - a[1])

  return (
    <section className="space-y-3">
      <h1>{w.title}</h1>
      <WeekPicker monday={monday} onChange={setMonday} />
      {!data ? (
        <SkeletonGroup className="space-y-3">
          <Skeleton className="h-36 w-full rounded-3xl" />
          <Skeleton className="h-40 w-full rounded-3xl" />
        </SkeletonGroup>
      ) : (
        <>
          {/* Did I train as planned? */}
          <div className="flex items-center gap-4 rounded-3xl bg-neutral-50 p-4">
            <Ring value={data.planned ? data.sessions.length / data.planned : data.sessions.length ? 1 : 0} size={92}>
              <p className="font-display text-3xl leading-none font-extrabold">
                {data.sessions.length}
                {data.planned ? <span className="text-xl text-neutral-400">/{data.planned}</span> : null}
              </p>
              <p className="mt-0.5 text-[9px] leading-tight font-semibold tracking-wider text-neutral-500 uppercase">{w.workouts}</p>
            </Ring>
            <div className={`grid min-w-0 flex-1 gap-3 ${data.km ? 'grid-cols-3' : 'grid-cols-2'}`}>
              <Metric value={data.minutes} unit="min" label={w.time} />
              <Metric value={data.kcal || '—'} label="kcal" />
              {data.km > 0 && <Metric value={data.km.toLocaleString(intl)} unit="km" label={w.distance} />}
            </div>
          </div>

          {/* What did I do? One row per session, a tap opens it. */}
          <div className="rounded-3xl bg-neutral-50 px-4 py-3">
            <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{w.sessionsTitle}</p>
            {data.sessions.length === 0 ? (
              <p className="py-2 text-sm text-neutral-500">{w.noSessions}</p>
            ) : (
              <ul className="divide-y divide-neutral-200">
                {data.sessions.map((s) => (
                  <li key={s.id}>
                    <Link to="/allenamento/sessione/$id" params={{ id: String(s.id) }} className="flex items-center gap-3 py-2.5 transition active:opacity-60">
                      <span className="w-7 shrink-0 text-center text-xl" aria-hidden>
                        {activityOf(s.activity)?.icon ?? '💪'}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{sessionLabel(s)}</span>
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
            )}
          </div>

          {/* What did I train? Sets per muscle against the usual weekly range. */}
          {muscles.length > 0 && (
            <div className="space-y-2 rounded-3xl bg-neutral-50 px-4 py-3">
              <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{w.muscles}</p>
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
              <p className="text-[11px] text-neutral-500">{w.musclesHint(SETS_GOAL, SETS_FULL)}</p>
            </div>
          )}

          {/* Did I get stronger? Only the lifts that beat every earlier best this week. */}
          {data.records.length > 0 && (
            <div className="rounded-3xl bg-neutral-50 px-4 py-3">
              <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{w.records}</p>
              <ul className="divide-y divide-neutral-200">
                {data.records.map((r) => (
                  <li key={r.exerciseId} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 truncate">🏆 {r.name}</span>
                    <span className="shrink-0 text-right">
                      <b className="font-semibold">
                        {r.reps} × {r.loadKg.toLocaleString(intl)} kg
                      </b>
                      {r.previous && (
                        <span className="block text-[11px] text-neutral-500">
                          {w.before(`${r.previous.reps} × ${r.previous.loadKg.toLocaleString(intl)} kg`)}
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
