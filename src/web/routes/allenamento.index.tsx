import { intl, t } from '@/web/lib/i18n'
import { ask } from '@/web/components/Confirm'
import { routinesFor } from '@/shared/routines'
import { routineMinutes } from '@/web/components/RoutineCard'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useFadeBelow } from '@/web/lib/fade'
import { useSwipe } from '@/web/lib/swipe'
import { buzz } from '@/web/lib/haptics'
import { PagerSkeleton, Screen } from '@/web/components/Pager'
import { Button, Metric } from '@/web/components/ui'
import { Effort } from '@/web/components/Effort'
import { LEVELS, activityOf, inLevel, type Level, type Place } from '@/shared/training'
import { ExerciseThumb } from '@/web/components/ExerciseMedia'
import { ActivityIcon, IconDumbbell } from '@/web/components/icons'
import { Sheet } from '@/web/components/Sheet'
import { LogActivity } from '@/web/components/LogActivity'
import { todayISO } from '@/web/lib/diary'
import { addDays, mondayOf, weekdayOf } from '@/shared/nutrition'
import {
  capitalize,
  muscleLabel,
  sessionLabel,
  targetLabel,
  trainingTodayQuery,
  useDeleteSession,
  usePlaceResolver,
  useStartSession,
  useTrainingToday,
  type ProgramDay,
  type TrainingToday,
  weekdayName,
} from '@/web/lib/training'
import { prefetch } from '@/web/lib/query'
import { PendingSync } from '@/web/components/PendingSync'

const w = t.training.home

export const Route = createFileRoute('/allenamento/')({ loader: () => prefetch(trainingTodayQuery(todayISO())), component: TrainingHome })

type Session = TrainingToday['sessions'][number]
type WeekSession = TrainingToday['week'][number]

/*
  Today, on one screen, in exactly one of three states:
  - a session is in progress → only "Riprendi" (no way to start another one);
  - today's training is done → a summary, with a discreet "Allenati di nuovo";
  - nothing yet → one big day card with "Inizia"; version and place as the day was done last time ("Modifica" changes them).
*/
function TrainingHome() {
  const date = todayISO()
  const { data, isLoading } = useTrainingToday(date)
  const [again, setAgain] = useState(false)

  if (isLoading || !data)
    return (
      <Screen title={w.title} hideTitle>
        <PagerSkeleton tabs={0} />
      </Screen>
    )
  const { program, sessions } = data
  const open = sessions.find((s) => !s.finishedAt)
  // Finished today, from the week list: its set count leaves cardio out (a run is not "1 set").
  const done = data.week.filter((s) => s.date === date)

  const programLink = program ? (
    <Link to="/allenamento/schede" className="hit min-w-0 shrink truncate rounded-full bg-neutral-100 px-4 py-2 text-xs font-bold tracking-wide uppercase">
      {program.program.name}
    </Link>
  ) : undefined

  // No visible "Oggi": the week strip right below already says which day it is, and a title saying
  // "today" over a calendar of the whole week was misleading.
  return (
    <Screen title={w.title} action={programLink} hideTitle>
      <PendingSync />
      {open ? (
        <InProgress session={open} />
      ) : done.length && !again ? (
        <Done sessions={done} onAgain={() => setAgain(true)} />
      ) : !program ? (
        <NoProgram />
      ) : (
        <Plan data={data} date={date} />
      )}
    </Screen>
  )
}

function InProgress({ session }: { session: Session }) {
  const remove = useDeleteSession()
  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="space-y-4 rounded-3xl bg-neutral-50 p-5 ring-1 ring-accent-200">
        <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{t.training.inProgress}</p>
        <p className="font-display text-3xl leading-none font-extrabold uppercase">{sessionLabel(session)}</p>
        <p className="text-xs font-semibold tracking-wider text-neutral-500 uppercase">
          {[t.labels.levels[session.level as Level], session.place && t.labels.places[session.place]].filter(Boolean).join(' · ')}
        </p>
        <Metric value={session.setCount} label={w.setsDone(session.setCount)} />
      </div>
      <Link
        to="/allenamento/sessione/$id"
        params={{ id: String(session.id) }}
        className="mt-auto block rounded-full bg-accent-600 py-4 text-center text-base font-bold tracking-wide text-white uppercase"
      >
        {w.resume}
      </Link>
      <button
        type="button"
        className="py-1 text-center text-sm text-neutral-500"
        disabled={remove.isPending}
        onClick={() => ask(w.cancelAsk, { message: t.training.setsLost, confirmLabel: w.cancelSession }).then((ok) => void (ok && remove.mutate(session.id)))}
      >
        {w.cancelSession}
      </button>
    </div>
  )
}

function Done({ sessions, onAgain }: { sessions: WeekSession[]; onAgain: () => void }) {
  const remove = useDeleteSession()
  // One session today: it can be deleted from here (logged by mistake). With more, each one from its own page.
  const one = sessions.length === 1 ? sessions[0]! : null
  return (
    <div className="flex flex-1 flex-col gap-3">
      <DoneSummary title={w.doneToday} sessions={sessions} />
      <div className="mt-auto flex flex-wrap justify-center gap-x-6">
        <button type="button" className="hit py-1 text-sm text-neutral-600" onClick={onAgain}>
          {w.trainAgain}
        </button>
        <LogButton className="hit py-1 text-sm text-neutral-600" />
        {one && (
          <button
            type="button"
            className="hit py-1 text-sm text-red-600"
            disabled={remove.isPending}
            onClick={() =>
              ask(t.training.deleteWorkoutAsk, { message: t.training.deleteWorkoutHint, confirmLabel: t.common.delete }).then(
                (ok) => void (ok && remove.mutate(one.id)),
              )
            }
          >
            {t.training.deleteWorkout}
          </button>
        )}
      </div>
    </div>
  )
}

type DoneSession = Pick<WeekSession, 'id' | 'label' | 'activity' | 'durationMin' | 'setCount' | 'kcalEst' | 'rpe' | 'km'>

/*
  What was done on a day. Up to five sessions: a mosaic that fills the room, each tile as tall as its
  minutes (a lone session takes it all), every tile opening its session. More than five: the day's
  totals, then one row per session.
*/
const MOSAIC_MAX = 5

function DoneSummary({ title, sessions }: { title: string; sessions: DoneSession[] }) {
  const [mosaic, mosaicFade] = useFadeBelow<HTMLDivElement>(sessions.map((x) => x.id).join())
  const kcal = sessions.reduce((sum, x) => sum + (x.kcalEst ?? 0), 0)
  const sets = sessions.reduce((sum, x) => sum + x.setCount, 0)
  const km = Math.round(sessions.reduce((sum, x) => sum + (x.km ?? 0), 0) * 10) / 10
  const metrics = (
    // Runs and walks have no sets: the count shows only when there is one, km only when there are some.
    <div className={`grid gap-3 ${sets && km ? 'grid-cols-4' : sets || km ? 'grid-cols-3' : 'grid-cols-2'}`}>
      <Metric value={Math.round(sessions.reduce((sum, x) => sum + (x.durationMin ?? 0), 0))} unit="min" label={t.training.durationLabel} />
      {km > 0 && <Metric value={km.toLocaleString(intl)} unit="km" label={w.distance} />}
      {sets > 0 && <Metric value={sets} label={t.training.setsLabel} />}
      <Metric value={kcal ? Math.round(kcal) : '—'} label={w.kcalEst} />
    </div>
  )

  if (sessions.length === 1) {
    const one = sessions[0]!
    return (
      <Link
        to="/allenamento/sessione/$id"
        params={{ id: String(one.id) }}
        className="flex min-h-0 flex-1 flex-col justify-between gap-4 rounded-3xl bg-neutral-50 p-5 transition active:scale-[0.98]"
      >
        <div className="space-y-4">
          <p className="flex items-baseline justify-between gap-3 text-[11px] font-bold tracking-wider uppercase">
            <span className="text-accent-600">{title}</span>
            <span className="text-accent-700">{w.open}</span>
          </p>
          <p className="font-display text-3xl leading-none font-extrabold uppercase">
            {activityOf(one.activity) && <ActivityIcon id={one.activity} className="mr-2 inline size-8 -translate-y-1 text-accent-700" />}
            {sessionLabel(one)}
          </p>
          {metrics}
        </div>
        <Effort rpe={one.rpe} />
      </Link>
    )
  }

  if (sessions.length <= MOSAIC_MAX) {
    // Sessions without a duration count as half an hour; a floor keeps a short one readable.
    const minutes = (x: DoneSession) => Math.max(10, x.durationMin ?? 30)
    const total = sessions.reduce((sum, x) => sum + minutes(x), 0)
    const large = (x: DoneSession) => minutes(x) / total >= 0.3
    // Each tile keeps the height its content needs; on a short screen the mosaic scrolls (faded at the bottom).
    return (
      <div
        ref={mosaic}
        className="no-scrollbar grid min-h-0 flex-1 gap-2 overflow-y-auto"
        style={{ ...mosaicFade, gridTemplateRows: sessions.map((x) => `minmax(${large(x) ? '8.5rem' : '3.75rem'}, ${minutes(x)}fr)`).join(' ') }}
      >
        {sessions.map((x, i) => (
          <MosaicTile key={x.id} session={x} title={i === 0 ? title : null} large={large(x)} />
        ))}
      </div>
    )
  }

  return (
    <>
      <div className="space-y-4 rounded-3xl bg-neutral-50 p-5">
        <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{title}</p>
        <p className="font-display text-3xl leading-none font-extrabold uppercase">{t.training.sessions(sessions.length)}</p>
        {metrics}
      </div>
      <ul className="no-scrollbar min-h-0 shrink divide-y divide-neutral-200 overflow-y-auto rounded-3xl bg-neutral-50 px-4">
        {sessions.map((x) => (
          <li key={x.id}>
            <Link to="/allenamento/sessione/$id" params={{ id: String(x.id) }} className="flex items-center gap-3 py-3 transition active:opacity-60">
              <ActivityIcon id={x.activity} className="size-6 shrink-0 text-accent-700" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{sessionLabel(x)}</span>
                <span className="block truncate text-xs text-neutral-500">
                  {[
                    x.durationMin ? `${Math.round(x.durationMin)}′` : null,
                    x.km ? `${x.km.toLocaleString(intl)} km` : null,
                    x.setCount ? t.training.sets(x.setCount) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              {x.kcalEst ? <span className="shrink-0 text-xs text-neutral-500 tabular-nums">{Math.round(x.kcalEst)} kcal</span> : null}
              <span className="text-neutral-400" aria-hidden>
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}

// One session of the day's mosaic. Large tiles (a big share of the day) show the effort too.
function MosaicTile({ session: x, title, large }: { session: DoneSession; title: string | null; large: boolean }) {
  const facts = [
    x.durationMin ? `${Math.round(x.durationMin)}′` : null,
    x.km ? `${x.km.toLocaleString(intl)} km` : null,
    x.setCount ? t.training.sets(x.setCount) : null,
    x.kcalEst ? `${Math.round(x.kcalEst)} kcal` : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const icon = <ActivityIcon id={x.activity} className={large ? 'mr-2 inline size-7 -translate-y-0.5 text-accent-700' : 'size-6 shrink-0 text-accent-700'} />
  return (
    <Link
      to="/allenamento/sessione/$id"
      params={{ id: String(x.id) }}
      className={`flex min-h-0 overflow-hidden rounded-3xl bg-neutral-50 px-4 transition active:scale-[0.98] ${large ? 'flex-col justify-between gap-2 py-4' : 'items-center gap-3 py-2'}`}
    >
      {large ? (
        <>
          <div className="min-w-0 space-y-1">
            {title && <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{title}</p>}
            <p className="line-clamp-2 font-display text-3xl leading-none font-extrabold uppercase">
              {icon}
              {sessionLabel(x)}
            </p>
            <p className="truncate text-xs font-semibold text-neutral-500 tabular-nums">{facts}</p>
          </div>
          <Effort rpe={x.rpe} size="sm" />
        </>
      ) : (
        <>
          {icon}
          <span className="min-w-0 flex-1">
            {title && <span className="block text-[11px] font-bold tracking-wider text-accent-600 uppercase">{title}</span>}
            <span className="block truncate font-display text-xl leading-none font-extrabold uppercase">{sessionLabel(x)}</span>
            <span className="block truncate text-xs text-neutral-500 tabular-nums">{facts}</span>
          </span>
          <span className="text-neutral-400" aria-hidden>
            ›
          </span>
        </>
      )}
    </Link>
  )
}

// An activity done outside the app (a run with the watch): logged afterwards, any past day.
// `big`: the page's main button (no program to follow), else a small link.
function LogButton({ className, big }: { className: string; big?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {big ? (
        <Button variant="secondary" className={className} onClick={() => setOpen(true)}>
          {w.logActivity}
        </Button>
      ) : (
        <button type="button" className={className} onClick={() => setOpen(true)}>
          {w.logActivity}
        </button>
      )}
      {open && <LogActivity onClose={() => setOpen(false)} />}
    </>
  )
}

function NoProgram() {
  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="space-y-2 rounded-3xl bg-neutral-50 p-5 text-sm text-neutral-600">
        <p>{w.noProgram}</p>
        <p>
          {w.noProgramAsk}{' '}
          <Link to="/allenamento/schede/$id" params={{ id: 'nuova' }} className="font-semibold text-accent-700">
            {w.noProgramLink}
          </Link>
          .
        </p>
      </div>
      <LogButton big className="mt-auto w-full" />
    </div>
  )
}

function Plan({ data, date }: { data: TrainingToday; date: string }) {
  const navigate = useNavigate()
  const start = useStartSession()
  const { program, suggestedDayId, places, estimates, fatigue, week, lastSetup } = data
  const days = program!.days
  // After a run of very hard sessions, today starts from the short version.
  const baseLevel: Level = fatigue ? 1 : 2
  // Version and place picked with "Modifica", per program day (until the page is left).
  const [edits, setEdits] = useState<Record<number, { level?: Level; place?: Place }>>({})
  const gym = (places as Place[]).includes('palestra') ? 'palestra' : ((places[0] as Place | undefined) ?? null)
  // Each day starts as it was done last time (the short version still wins after hard sessions), else
  // the middle version at the gym.
  const setupOf = (d: ProgramDay) => {
    const last = lastSetup[d.id]
    const edit = edits[d.id]
    const lastLevel = last ? (last.level as Level) : null
    const level = edit?.level ?? (fatigue ? 1 : (lastLevel ?? baseLevel))
    const lastPlace = last?.place && (places as string[]).includes(last.place) ? (last.place as Place) : null
    const place = edit?.place ?? lastPlace ?? gym
    const why =
      edit?.level || edit?.place
        ? null
        : fatigue && lastLevel && lastLevel > 1
          ? w.shortForFatigue
          : last
            ? w.asLastTime(new Date(`${last.date}T12:00`).toLocaleDateString(intl, { day: 'numeric', month: 'short' }))
            : null
    return { level, place, why }
  }
  const edit = (d: ProgramDay, change: { level?: Level; place?: Place }) => setEdits((e) => ({ ...e, [d.id]: { ...e[d.id], ...change } }))
  const today = weekdayOf(date)
  // With suggested weekdays the strip shows the whole week; without, the days rotate.
  const byWeekday = days.some((d) => d.weekday)
  const [weekday, setWeekday] = useState(today)
  const [dayId, setDayId] = useState<number | null>(null)
  // Which way the last swipe went: the new day's card slides in from that side (0 = picked by tapping).
  const [slide, setSlide] = useState<1 | -1 | 0>(0)
  const day = byWeekday
    ? (days.find((d) => d.id === dayId) ?? days.find((d) => d.weekday === weekday))
    : (days.find((d) => d.id === (dayId ?? suggestedDayId)) ?? days[0])
  // mutateAsync, not mutate's onSuccess: once the session exists this card unmounts (the page
  // switches to "In corso") and a per-call onSuccess would never fire.
  const begin = (d: ProgramDay) =>
    start
      .mutateAsync({ date, programDayId: d.id, level: setupOf(d).level, place: setupOf(d).place })
      .then((s) => navigate({ to: '/allenamento/sessione/$id', params: { id: String(s.id) } }))
      .catch(() => {})
  // This week, Monday to Sunday: what was done on each date, and where each program day was done.
  const monday = mondayOf(date)
  const doneOn = (n: number) => week.filter((s) => s.date === addDays(monday, n - 1))
  const doneWhere = (d: ProgramDay) => week.find((s) => s.programDayId === d.id)
  const label = (d: ProgramDay) => {
    const done = doneWhere(d)
    if (done) return done.date === date ? w.doneToday : w.doneOn(weekdayName(weekdayOf(done.date)))
    if (byWeekday && weekday < today && d.weekday === weekday) return w.missed(capitalize(weekdayName(weekday)))
    return d.weekday === today ? w.plannedToday : d.weekday ? w.plannedOn(weekdayName(d.weekday)) : d.id === suggestedDayId ? w.suggestedToday : ''
  }
  // Swiping the card moves through the week (Monday to Sunday), or through the program's days when they rotate.
  const swipe = useSwipe((direction) => {
    if (byWeekday) {
      const next = weekday + direction
      if (next < 1 || next > 7) return
      setWeekday(next)
      setDayId(null)
    } else {
      const next = days[days.findIndex((d) => d.id === day?.id) + direction]
      if (!next) return
      setDayId(next.id)
    }
    setSlide(direction)
    buzz(10)
  })
  // A day picked other than today's still starts today: the button says so.
  const startLabel = (d: ProgramDay) => (doneWhere(d) ? w.redo : !byWeekday || d.weekday === today ? w.start : w.doToday)
  // A past day with something done shows what was done, not the program.
  const pastDone = byWeekday && weekday !== today ? doneOn(weekday) : []

  return (
    <>
      {fatigue && (
        <p className="rounded-2xl bg-amber-50 px-3.5 py-2 text-xs leading-snug text-amber-600">
          <b>{w.fatigue(fatigue.rpes.join(', '))}</b> {w.fatigueHint}
        </p>
      )}
      {/* The week on top, like a calendar's week view: weekday and date; the days the program trains are in the
          area color, the rest can still be picked. */}
      {byWeekday ? (
        <div className="grid grid-cols-7 gap-1.5">
          {[1, 2, 3, 4, 5, 6, 7].map((n) => {
            const planned = days.filter((d) => d.weekday === n)
            const trains = planned.length > 0
            const done = doneOn(n).length > 0
            // Planned for a past day and not done that day nor elsewhere this week.
            const missed = trains && n < today && !done && !planned.some(doneWhere)
            return (
              <button
                key={n}
                type="button"
                aria-label={
                  missed ? w.missed(capitalize(weekdayName(n))) : done ? w.dayDone(capitalize(weekdayName(n))) : n === today ? t.common.today : weekdayName(n)
                }
                aria-pressed={n === weekday}
                onClick={() => {
                  setWeekday(n)
                  setDayId(null)
                  setSlide(0)
                }}
                className={[
                  'relative flex flex-col items-center gap-0.5 rounded-2xl py-1.5',
                  // Picked: solid; training days: the area color; missed ones grey and struck through; today: a ring.
                  n === weekday
                    ? 'bg-neutral-900 text-neutral-50'
                    : missed
                      ? 'bg-neutral-100 text-neutral-500'
                      : trains
                        ? 'bg-accent-100 text-accent-700'
                        : 'bg-neutral-100 text-neutral-500',
                  n === today && n !== weekday && 'ring-2 ring-accent-600 ring-inset',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <span className="text-[11px] leading-none font-bold uppercase">{weekdayName(n, 'short')}</span>
                <span className={`font-display text-xl leading-none font-extrabold tabular-nums ${missed ? 'line-through' : ''}`}>
                  {Number(addDays(monday, n - 1).slice(8))}
                </span>
                {done && <DoneBadge />}
              </button>
            )
          })}
        </div>
      ) : (
        days.length > 1 && (
          <div className="no-scrollbar flex gap-2 overflow-x-auto">
            {days.map((d, i) => (
              <button
                key={d.id}
                type="button"
                aria-pressed={d.id === day?.id}
                onClick={() => {
                  setDayId(d.id)
                  setSlide(0)
                }}
                className={
                  d.id === day?.id
                    ? 'relative shrink-0 rounded-full bg-neutral-900 px-3.5 py-1.5 text-xs font-bold text-neutral-50 uppercase'
                    : 'relative shrink-0 rounded-full bg-neutral-100 px-3.5 py-1.5 text-xs font-semibold text-neutral-600 uppercase'
                }
              >
                {w.dayChip(i + 1)}
                {doneWhere(d) && <DoneBadge />}
              </button>
            ))}
          </div>
        )
      )}
      <div
        key={byWeekday ? weekday : day?.id}
        {...swipe}
        className={`flex min-h-0 flex-1 flex-col gap-3 ${slide > 0 ? 'day-from-right' : slide < 0 ? 'day-from-left' : ''}`}
      >
        {pastDone.length ? (
          <DoneSummary title={w.dayDone(capitalize(weekdayName(weekday)))} sessions={pastDone} />
        ) : day ? (
          <DayCard
            day={day}
            meta={label(day)}
            {...setupOf(day)}
            onLevel={(level) => edit(day, { level })}
            places={places as Place[]}
            onPlace={(place) => edit(day, { place })}
            minutes={estimates[day.id]?.[setupOf(day).level]}
            startLabel={startLabel(day)}
            onStart={() => begin(day)}
            disabled={start.isPending}
          />
        ) : (
          <RestCard
            days={days}
            weekday={weekday}
            today={today}
            past={weekday < today}
            suggestedDayId={suggestedDayId}
            minutes={(id) => {
              const d = days.find((x) => x.id === id)
              return estimates[id]?.[d ? setupOf(d).level : baseLevel]
            }}
            onPick={setDayId}
          />
        )}
      </div>
      <div className="flex items-center justify-end gap-4">
        <LogButton className="hit shrink-0 py-1 text-xs font-semibold text-neutral-600" />
      </div>
      {start.error && <p className="text-sm text-red-600">{start.error.message}</p>}
    </>
  )
}

// A day the program does not train: rest, or any day of the program done anyway.
function RestCard({
  days,
  weekday,
  today,
  past,
  suggestedDayId,
  minutes,
  onPick,
}: {
  days: ProgramDay[]
  weekday: number
  today: number
  past: boolean
  suggestedDayId: number | null
  minutes: (dayId: number) => number | undefined
  onPick: (dayId: number) => void
}) {
  const [restList, restFade] = useFadeBelow<HTMLUListElement>(`${weekday}-${days.length}`)
  // The day the rotation would pick comes first.
  const sorted = [...days].sort((a, b) => Number(b.id === suggestedDayId) - Number(a.id === suggestedDayId))
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 rounded-3xl bg-neutral-50 p-5">
      <div>
        <p className="text-[11px] font-bold tracking-wider text-neutral-500 uppercase">{weekday === today ? t.common.today : weekdayName(weekday)}</p>
        <p className="font-display text-3xl leading-none font-extrabold uppercase">{w.rest}</p>
        <p className="mt-2 text-sm text-neutral-500">{past ? w.restPast : w.restPick}</p>
      </div>
      {!past && (
        <ul ref={restList} className="no-scrollbar min-h-0 flex-1 space-y-1.5 overflow-y-auto" style={restFade}>
          {sorted.map((d) => (
            <li key={d.id}>
              <button
                type="button"
                onClick={() => onPick(d.id)}
                className="flex w-full items-center justify-between gap-3 rounded-2xl bg-neutral-100 px-4 py-3 text-left"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold uppercase">{d.name}</span>
                  <span className="block text-xs text-neutral-500">
                    {[d.id === suggestedDayId && w.nextInProgram, d.weekday && w.plannedOn(weekdayName(d.weekday))].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {!!minutes(d.id) && <span className="shrink-0 text-xs text-neutral-500">~{minutes(d.id)}′</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// The ✓ on a week chip: something was done that day.
function DoneBadge() {
  return (
    <span
      aria-hidden
      className="absolute -top-1 -right-0.5 flex size-3.5 items-center justify-center rounded-full bg-accent-600 text-[9px] leading-none text-white"
    >
      ✓
    </span>
  )
}

function DayCard({
  day,
  meta: label,
  level,
  onLevel,
  place,
  places,
  onPlace,
  why,
  minutes,
  startLabel,
  onStart,
  disabled,
}: {
  day: ProgramDay
  meta: string
  level: Level
  onLevel: (level: Level) => void
  place: Place | null
  places: Place[]
  onPlace: (place: Place) => void
  // Where the version and place come from ("come l'ultima volta · 25 nov"), null when picked here.
  why: string | null
  minutes?: number
  startLabel: string
  onStart: () => void
  disabled?: boolean
}) {
  const rows = day.exercises.filter((e) => inLevel(e, level))
  const resolved = usePlaceResolver(place)(rows.map((e) => ({ exerciseId: e.exerciseId, name: e.exercise.name, media: e.exercise.media })))
  const kept = rows.filter((_, i) => !resolved[i]?.missing)
  const routines = routinesFor(
    kept.map((e) => e.exercise),
    level,
  )
  // The day by muscle group, in the order the groups first come up: each exercise under its main
  // muscle (runs and other cardio together). The card counts them, the sheet lists them.
  const groups: { key: string; label: string; items: { e: ProgramDay['exercises'][number]; i: number }[] }[] = []
  rows.forEach((e, i) => {
    const key = e.exercise.kind === 'cardio' ? 'cardio' : (e.exercise.muscles[0] ?? 'other')
    const group = groups.find((g) => g.key === key)
    if (group) group.items.push({ e, i })
    else groups.push({ key, label: key === 'cardio' ? t.labels.kinds.cardio : key === 'other' ? w.otherMuscles : muscleLabel(key), items: [{ e, i }] })
  })
  const meta = [label, rows.length && w.exercises(kept.length), minutes && `~${minutes}′`].filter(Boolean).join(' · ')
  const routineLine = routines && w.routines(routineMinutes(routines.warmup), routineMinutes(routines.cooldown))
  const [all, setAll] = useState(false)
  const [editing, setEditing] = useState(false)
  const [exerciseList, exerciseFade] = useFadeBelow<HTMLDivElement>(`${day.id}-${level}-${place}`)
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 rounded-3xl bg-neutral-50 p-5 ring-1 ring-accent-200">
      <div>
        <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{meta}</p>
        <p className="font-display text-3xl leading-none font-extrabold uppercase">{day.name}</p>
      </div>
      {/* The muscle groups, each with how many exercises; the whole list is one tap target that opens the
          exercises by group, with photos. A very long day scrolls inside the card, faded at the bottom while there is more. */}
      {rows.length ? (
        <div
          ref={exerciseList}
          role="button"
          tabIndex={0}
          aria-label={`${w.seeAll}: ${day.name}`}
          onClick={() => setAll(true)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return
            e.preventDefault()
            setAll(true)
          }}
          className="no-scrollbar min-h-0 flex-1 cursor-pointer overflow-y-auto"
          style={exerciseFade}
        >
          <ul className="divide-y divide-neutral-200">
            {groups.map((g) => {
              // What will be done here: exercises skipped for missing equipment don't count.
              const n = g.items.filter(({ i }) => !resolved[i]?.missing).length
              return (
                <li key={g.key} className={`flex items-center justify-between gap-3 py-2 first:pt-0 ${n ? '' : 'opacity-50'}`}>
                  <span className="min-w-0 truncate text-[13px] font-bold tracking-wider text-accent-700 uppercase">{g.label}</span>
                  <span className="flex shrink-0 items-baseline gap-1.5">
                    <span className="font-display text-2xl leading-none font-extrabold text-neutral-900 tabular-nums">{n}</span>
                    <span className="text-[11px] font-medium text-neutral-500">{w.exerciseWord(n)}</span>
                  </span>
                </li>
              )
            })}
          </ul>
          <p className="pt-1 text-xs font-semibold text-neutral-700">{w.seeAll} ›</p>
        </div>
      ) : (
        <p className="min-h-0 flex-1 text-sm text-neutral-500">{w.noExercises}</p>
      )}
      {/* How long and where: as last time, so usually just one quiet line; "Modifica" opens the switches. */}
      {editing ? (
        <div className="-my-1 flex flex-wrap items-center gap-2">
          <MiniSwitch value={level} options={LEVELS.map((l) => ({ value: l.value, label: t.labels.levels[l.value] }))} onChange={onLevel} />
          {places.length > 1 && place && <MiniSwitch value={place} options={places.map((p) => ({ value: p, label: t.labels.places[p] }))} onChange={onPlace} />}
          <button type="button" className="hit ml-auto py-1 text-xs font-semibold text-accent-700" onClick={() => setEditing(false)}>
            {t.common.done}
          </button>
        </div>
      ) : (
        <div className="-my-1 flex items-center gap-2 text-xs">
          <span className="shrink-0 font-semibold text-neutral-900">
            {[t.labels.levels[level], place && places.length > 1 && t.labels.places[place]].filter(Boolean).join(' · ')}
          </span>
          {why && <span className="min-w-0 truncate text-neutral-500">{why}</span>}
          <button type="button" className="hit ml-auto shrink-0 py-1 font-semibold text-neutral-600" onClick={() => setEditing(true)}>
            {t.common.edit}
          </button>
        </div>
      )}
      <Button className="w-full py-4 text-base" disabled={disabled || !rows.length} onClick={onStart}>
        {startLabel}
      </Button>
      {all && (
        <Sheet title={day.name} onClose={() => setAll(false)}>
          {/* The same groups as the card, each with its exercises; the numbers are the order they are done in. */}
          {groups.map((g) => (
            <section key={g.key} className="space-y-1.5">
              <h3 className="flex items-baseline justify-between text-[11px] font-bold tracking-wider text-accent-600 uppercase">
                {g.label}
                <span className="font-medium text-neutral-500 tabular-nums">{g.items.length}</span>
              </h3>
              <ol className="space-y-1.5">
                {g.items.map(({ e, i }) => {
                  const here = resolved[i]!
                  return (
                    <li key={e.id} className={`flex items-center gap-3 rounded-2xl bg-neutral-100 p-2 pr-3 ${here.missing ? 'opacity-50' : ''}`}>
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-xs font-bold text-neutral-50 tabular-nums">
                        {i + 1}
                      </span>
                      <ExerciseThumb media={here.media} className="size-12" fallback={<IconDumbbell className="size-5 text-neutral-400" />} />
                      <span className="min-w-0 flex-1">
                        <span className={`line-clamp-2 text-sm leading-tight font-semibold text-neutral-900 ${here.missing ? 'line-through' : ''}`}>
                          {here.name}
                        </span>
                        <span className="block text-xs text-neutral-500 tabular-nums">{targetLabel(e, { brief: true })}</span>
                        {here.insteadOf && <span className="block truncate text-xs text-accent-700">{t.training.instead(here.insteadOf)}</span>}
                        {here.missing && <span className="block truncate text-xs text-amber-600">{w.skipNoEquipment}</span>}
                      </span>
                    </li>
                  )
                })}
              </ol>
            </section>
          ))}
          {routineLine && <p className="text-xs text-neutral-500">{routineLine}</p>}
        </Sheet>
      )}
    </div>
  )
}

// A small segmented switch that fits inside a card.
function MiniSwitch<T extends string | number>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-full bg-neutral-100 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`hit rounded-full px-2 py-1 text-[11px] font-bold uppercase ${o.value === value ? 'bg-neutral-900 text-neutral-50' : 'text-neutral-600'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
