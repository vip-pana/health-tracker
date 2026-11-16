import { intl, t } from '@/web/lib/i18n'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { WeekPicker, shortDate as fmt } from '@/web/components/WeekPicker'
import { addDays, mondayOf } from '@/shared/nutrition'
import { formatDay, todayISO } from '@/web/lib/diary'
import { muscleLabel, sessionLabel, trainingStatsQuery, useTrainingStats, useTrainingToday } from '@/web/lib/training'
import { Skeleton, SkeletonGroup } from '@/web/components/ui'
import { Effort } from '@/web/components/Effort'
import { activityOf, type Level } from '@/shared/training'
import { prefetch } from '@/web/lib/query'

const w = t.training.stats

export const Route = createFileRoute('/allenamento/progressi')({
  loader: () => {
    const monday = mondayOf(todayISO())
    prefetch(trainingStatsQuery(monday, addDays(monday, 6)))
  },
  component: Progress,
})

// One week of training: sessions, volume per muscle, cardio, then all-time records.
function Progress() {
  const [monday, setMonday] = useState(() => mondayOf(todayISO()))
  const { data } = useTrainingStats(monday, addDays(monday, 6))
  const muscles = Object.entries(data?.setsPerMuscle ?? {}).sort((a, b) => b[1] - a[1])
  const max = Math.max(1, ...muscles.map(([, n]) => n))

  return (
    <section className="space-y-4">
      <h1>{w.title}</h1>
      <WeekPicker monday={monday} onChange={setMonday} />
      {!data ? (
        <SkeletonGroup className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex flex-col items-center gap-2 rounded-2xl bg-neutral-50 p-3">
                <Skeleton className="h-9 w-12" />
                <Skeleton className="h-3 w-14" />
              </div>
            ))}
          </div>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-3 w-full" />
          ))}
        </SkeletonGroup>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-2xl bg-neutral-50 p-3">
              <p className="font-display text-4xl leading-none font-extrabold">{data.sessions}</p>
              <p className="text-xs text-neutral-500">{w.sessions}</p>
            </div>
            <div className="rounded-2xl bg-neutral-50 p-3">
              <p className="font-display text-4xl leading-none font-extrabold">{data.km.toLocaleString(intl)}</p>
              <p className="text-xs text-neutral-500">km</p>
            </div>
            <div className="rounded-2xl bg-neutral-50 p-3">
              <p className="font-display text-4xl leading-none font-extrabold">
                {(data.tonnage / 1000).toLocaleString(intl, {
                  maximumFractionDigits: 1,
                })}
              </p>
              <p className="text-xs text-neutral-500">{w.tonnes}</p>
            </div>
          </div>
          {muscles.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs text-neutral-500">{w.perMuscle}</p>
              {muscles.map(([m, n]) => (
                <div key={m} className="flex items-center gap-2 text-sm">
                  <span className="w-24 shrink-0 text-neutral-600 capitalize">{muscleLabel(m)}</span>
                  <span className="h-3 flex-1 rounded bg-neutral-50">
                    <span className="block h-full rounded bg-accent-600" style={{ width: `${(n / max) * 100}%` }} />
                  </span>
                  <span className="w-6 text-right tabular-nums">{n}</span>
                </div>
              ))}
            </div>
          )}
          {data.records.length > 0 && (
            <div>
              <p className="mb-1 text-xs text-neutral-500">{w.records}</p>
              <ul className="divide-y divide-neutral-200 text-sm">
                {data.records.map((r) => (
                  <li key={r.exerciseId} className="flex justify-between gap-2 py-1.5">
                    <span className="truncate">{r.name}</span>
                    <span className="shrink-0 text-neutral-500">
                      {r.reps}×{r.loadKg} kg · <b className="text-neutral-800">{r.e1rm.toLocaleString(intl)}</b> · {fmt(r.date)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      <RecentSessions />
    </section>
  )
}

// Last sessions, newest first: one card each with what was done and how hard it felt.
function RecentSessions() {
  const { data } = useTrainingToday(todayISO())
  const recent = data?.recent ?? []
  return (
    <div className="space-y-2">
      <h2 className="text-xs font-semibold tracking-wider text-neutral-500 uppercase">{w.recent}</h2>
      {recent.length === 0 ? (
        <p className="text-sm text-neutral-500">{w.noSessions}</p>
      ) : (
        <ul className="space-y-2">
          {recent.map((s) => {
            const facts = [
              s.finishedAt && s.durationMin ? `${Math.round(s.durationMin)}′` : null,
              // A free activity (run, walk) is one effort: no exercise count.
              s.exercises && !s.activity ? t.training.exercises(s.exercises) : null,
              s.sets ? t.training.sets(s.sets) : null,
              s.tonnage ? `${s.tonnage.toLocaleString(intl)} kg` : null,
              s.km ? `${s.km.toLocaleString(intl)} km` : null,
              s.kcalEst ? `~${Math.round(s.kcalEst)} kcal` : null,
            ].filter(Boolean)
            return (
              <li key={s.id}>
                <Link to="/allenamento/sessione/$id" params={{ id: String(s.id) }} className="block space-y-2 rounded-2xl bg-neutral-50 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-display text-2xl leading-none font-extrabold uppercase">{sessionLabel(s)}</p>
                      <p className="mt-1 text-xs text-neutral-500">
                        <span className="capitalize">{formatDay(s.date)}</span>
                        {s.activity
                          ? ` · ${activityOf(s.activity)?.icon ?? ''}`
                          : [t.labels.levels[s.level as Level], s.place && t.labels.places[s.place]].filter(Boolean).map((x) => ` · ${x}`)}
                      </p>
                    </div>
                    {!s.finishedAt && (
                      <span className="shrink-0 rounded-full bg-accent-600 px-2.5 py-1 text-[10px] font-bold text-white uppercase">
                        {t.training.inProgress}
                      </span>
                    )}
                  </div>
                  {facts.length > 0 && <p className="text-sm font-semibold text-neutral-700">{facts.join(' · ')}</p>}
                  {s.finishedAt && <Effort rpe={s.rpe} size="sm" />}
                  {s.notes && <p className="line-clamp-2 text-xs text-neutral-500 italic">“{s.notes}”</p>}
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
