import { intl } from '@/web/lib/i18n'
import { ask } from '@/web/components/Confirm'
import { routinesFor } from '@/shared/routines'
import { routineMinutes } from '@/web/components/RoutineCard'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { PagerSkeleton, Screen } from '@/web/components/Pager'
import { Button, Metric, Segmented } from '@/web/components/ui'
import { Effort } from '@/web/components/Effort'
import { LEVELS, LEVEL_LABELS, PLACE_LABELS, activityOf, inLevel, type ActivityId, type Level, type Place } from '@/shared/training'
import { ActivityPicker } from '@/web/components/ActivityPicker'
import { LogActivity } from '@/web/components/LogActivity'
import { todayISO } from '@/web/lib/diary'
import { addDays, mondayOf, weekdayOf } from '@/shared/nutrition'
import { WEEKDAYS } from '@/web/lib/plans'
import {
  targetLabel,
  trainingTodayQuery,
  useDeleteSession,
  usePlaceResolver,
  useStartSession,
  useTrainingToday,
  type ProgramDay,
  type TrainingToday,
} from '@/web/lib/training'
import { prefetch } from '@/web/lib/query'

export const Route = createFileRoute('/allenamento/')({ loader: () => prefetch(trainingTodayQuery(todayISO())), component: TrainingHome })

type Session = TrainingToday['sessions'][number]
type WeekSession = TrainingToday['week'][number]

/*
  Today, on one screen, in exactly one of three states:
  - a session is in progress → only "Riprendi" (no way to start another one);
  - today's training is done → a summary, with a discreet "Allenati di nuovo";
  - nothing yet → pick time and place, then one big day card with "Inizia".
*/
function TrainingHome() {
  const date = todayISO()
  const { data, isLoading } = useTrainingToday(date)
  const [again, setAgain] = useState(false)

  if (isLoading || !data)
    return (
      <Screen title="Oggi">
        <PagerSkeleton tabs={0} />
      </Screen>
    )
  const { program, sessions } = data
  const open = sessions.find((s) => !s.finishedAt)
  const done = sessions.filter((s) => s.finishedAt)

  const programLink = program ? (
    <Link to="/allenamento/schede" className="min-w-0 shrink truncate rounded-full bg-neutral-100 px-4 py-2 text-xs font-bold tracking-wide uppercase">
      {program.program.name}
    </Link>
  ) : undefined

  return (
    <Screen title="Oggi" action={programLink}>
      {open ? (
        <InProgress session={open} />
      ) : done.length && !again ? (
        <Done sessions={done} onAgain={() => setAgain(true)} />
      ) : !program ? (
        <NoProgram date={date} />
      ) : (
        <Plan data={data} date={date} />
      )}
    </Screen>
  )
}

function InProgress({ session }: { session: Session }) {
  const remove = useDeleteSession()
  const activity = activityOf(session.activity)
  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="space-y-4 rounded-3xl bg-neutral-50 p-5 ring-1 ring-accent-200">
        <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">In corso</p>
        <p className="font-display text-4xl leading-none font-extrabold uppercase">
          {activity && <span className="mr-2 not-italic">{activity.icon}</span>}
          {session.label}
        </p>
        {/* A free activity has no version, place or sets: just when it started. */}
        {activity ? (
          <Metric value={new Date(session.createdAt).toLocaleTimeString(intl, { hour: '2-digit', minute: '2-digit' })} label="Iniziata alle" />
        ) : (
          <>
            <p className="text-xs font-semibold tracking-wider text-neutral-500 uppercase">
              {[LEVEL_LABELS[session.level as Level], session.place && PLACE_LABELS[session.place]].filter(Boolean).join(' · ')}
            </p>
            <Metric value={session.setCount} label={session.setCount === 1 ? 'serie fatta' : 'serie fatte'} />
          </>
        )}
      </div>
      <Link
        to="/allenamento/sessione/$id"
        params={{ id: String(session.id) }}
        className="mt-auto block rounded-full bg-accent-600 py-4 text-center text-base font-bold tracking-wide text-white uppercase"
      >
        Riprendi
      </Link>
      <button
        type="button"
        className="py-1 text-center text-sm text-neutral-500"
        disabled={remove.isPending}
        onClick={() =>
          ask('Annullare la sessione?', { message: 'Le serie segnate vanno perse.', confirmLabel: 'Annulla sessione' }).then(
            (ok) => void (ok && remove.mutate(session.id)),
          )
        }
      >
        Annulla sessione
      </button>
    </div>
  )
}

function Done({ sessions, onAgain }: { sessions: Session[]; onAgain: () => void }) {
  return (
    <div className="flex flex-1 flex-col gap-3">
      <DoneSummary title="Fatto oggi ✓" sessions={sessions} />
      <div className="mt-auto flex justify-center gap-6">
        <button type="button" className="py-1 text-sm text-neutral-500" onClick={onAgain}>
          Allenati di nuovo
        </button>
        <LogButton className="py-1 text-sm text-neutral-500" />
      </div>
    </div>
  )
}

// What was done on a day: name, duration, sets, kcal, effort of the last session, and a link to it.
function DoneSummary({ title, sessions }: { title: string; sessions: Pick<WeekSession, 'id' | 'label' | 'durationMin' | 'setCount' | 'kcalEst' | 'rpe'>[] }) {
  const s = sessions.at(-1)!
  const kcal = sessions.reduce((sum, x) => sum + (x.kcalEst ?? 0), 0)
  return (
    <>
      <div className="space-y-4 rounded-3xl bg-neutral-50 p-5">
        <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{title}</p>
        <p className="font-display text-4xl leading-none font-extrabold uppercase">{sessions.length > 1 ? `${sessions.length} sessioni` : s.label}</p>
        <div className="grid grid-cols-3 gap-3">
          <Metric value={Math.round(sessions.reduce((sum, x) => sum + (x.durationMin ?? 0), 0))} unit="min" label="Durata" />
          <Metric value={sessions.reduce((sum, x) => sum + x.setCount, 0)} label="Serie" />
          <Metric value={kcal ? Math.round(kcal) : '—'} label="Kcal stimate" />
        </div>
        <Effort rpe={s.rpe} />
      </div>
      <Link
        to="/allenamento/sessione/$id"
        params={{ id: String(s.id) }}
        className="block rounded-full bg-neutral-100 py-3.5 text-center text-sm font-bold tracking-wide uppercase"
      >
        Vedi la sessione
      </Link>
    </>
  )
}

// An activity done outside the app (a run with the watch): logged afterwards, any past day.
function LogButton({ className }: { className: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        Registra attività
      </button>
      {open && <LogActivity onClose={() => setOpen(false)} />}
    </>
  )
}

function NoProgram({ date }: { date: string }) {
  const navigate = useNavigate()
  const start = useStartSession()
  const [picking, setPicking] = useState(false)
  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="space-y-2 rounded-3xl bg-neutral-50 p-5 text-sm text-neutral-600">
        <p>Nessuna scheda attiva.</p>
        <p>
          Chiedila al coach (bolla in basso) oppure{' '}
          <Link to="/allenamento/schede/$id" params={{ id: 'nuova' }} className="font-semibold text-accent-700">
            creane una a mano
          </Link>
          .
        </p>
      </div>
      <Button variant="secondary" className="mt-auto w-full" disabled={start.isPending} onClick={() => setPicking(true)}>
        Sessione libera
      </Button>
      <LogButton className="py-1 text-center text-sm text-neutral-500" />
      {picking && (
        <ActivityPicker
          disabled={start.isPending}
          onClose={() => setPicking(false)}
          onPick={(activity) =>
            start
              .mutateAsync({ date, programDayId: null, activity })
              .then((s) => navigate({ to: '/allenamento/sessione/$id', params: { id: String(s.id) } }))
              .catch(() => {})
          }
        />
      )}
    </div>
  )
}

function Plan({ data, date }: { data: TrainingToday; date: string }) {
  const navigate = useNavigate()
  const start = useStartSession()
  const { program, suggestedDayId, places, estimates, levelMinutes, fatigue, week } = data
  const days = program!.days
  // After a run of very hard sessions, today starts from the short version.
  const [level, setLevel] = useState<Level>(fatigue ? 1 : 2)
  const [chosenPlace, setPlace] = useState<Place | null>(null)
  const today = weekdayOf(date)
  // With suggested weekdays the strip shows the whole week; without, the days rotate.
  const byWeekday = days.some((d) => d.weekday)
  const [weekday, setWeekday] = useState(today)
  const [dayId, setDayId] = useState<number | null>(null)
  const place = chosenPlace ?? (places[0] as Place | undefined) ?? null
  const day = byWeekday
    ? (days.find((d) => d.id === dayId) ?? days.find((d) => d.weekday === weekday))
    : (days.find((d) => d.id === (dayId ?? suggestedDayId)) ?? days[0])
  // mutateAsync, not mutate's onSuccess: once the session exists this card unmounts (the page
  // switches to "In corso") and a per-call onSuccess would never fire.
  const [picking, setPicking] = useState(false)
  const begin = (programDayId: number | null, activity?: ActivityId) =>
    start
      .mutateAsync({ date, programDayId, level, place, activity })
      .then((s) => navigate({ to: '/allenamento/sessione/$id', params: { id: String(s.id) } }))
      .catch(() => {})
  // This week, Monday to Sunday: what was done on each date, and where each program day was done.
  const monday = mondayOf(date)
  const doneOn = (n: number) => week.filter((s) => s.date === addDays(monday, n - 1))
  const doneWhere = (d: ProgramDay) => week.find((s) => s.programDayId === d.id)
  const weekdayName = (iso: string) => WEEKDAYS[weekdayOf(iso) - 1]!.toLowerCase()
  const label = (d: ProgramDay) => {
    const done = doneWhere(d)
    if (done) return done.date === date ? 'Fatto oggi ✓' : `Fatto ${weekdayName(done.date)} ✓`
    if (byWeekday && weekday < today && d.weekday === weekday) return `${WEEKDAYS[weekday - 1]} · non fatto`
    return d.weekday === today
      ? 'Previsto oggi'
      : d.weekday
        ? `Previsto ${WEEKDAYS[d.weekday - 1]!.toLowerCase()}`
        : d.id === suggestedDayId
          ? 'Consigliato oggi'
          : ''
  }
  // A day picked other than today's still starts today: the button says so.
  const startLabel = (d: ProgramDay) => (doneWhere(d) ? 'Rifallo oggi' : !byWeekday || d.weekday === today ? 'Inizia' : 'Fallo oggi')
  // A past day with something done shows what was done, not the program.
  const pastDone = byWeekday && weekday !== today ? doneOn(weekday) : []

  return (
    <>
      {fatigue && (
        <p className="rounded-2xl bg-amber-50 px-3.5 py-2 text-xs leading-snug text-amber-600">
          <b>Fatica alta di recente ({fatigue.rpes.join(', ')}).</b> Oggi meglio corto, o una settimana di scarico.
        </p>
      )}
      <Segmented
        value={String(level)}
        options={LEVELS.map((l) => ({ value: String(l.value), label: `${l.label} ${levelMinutes[l.value]}′` }))}
        onChange={(v) => setLevel(Number(v) as Level)}
      />
      {places.length > 1 && place && (
        <Segmented value={place} options={(places as Place[]).map((p) => ({ value: p, label: PLACE_LABELS[p] }))} onChange={(v) => setPlace(v as Place)} />
      )}
      {pastDone.length ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          <DoneSummary title={`${WEEKDAYS[weekday - 1]} · fatto ✓`} sessions={pastDone} />
        </div>
      ) : day ? (
        <DayCard
          day={day}
          meta={label(day)}
          level={level}
          place={place}
          minutes={estimates[day.id]?.[level]}
          startLabel={startLabel(day)}
          onStart={() => begin(day.id)}
          disabled={start.isPending}
        />
      ) : (
        <RestCard
          days={days}
          weekday={weekday}
          today={today}
          past={weekday < today}
          suggestedDayId={suggestedDayId}
          minutes={(id) => estimates[id]?.[level]}
          onPick={setDayId}
        />
      )}
      {/* The whole week: the days the program trains are in the area color, the rest can still be picked. */}
      {byWeekday ? (
        <div className="grid grid-cols-7 gap-1.5">
          {WEEKDAYS.map((w, i) => {
            const n = i + 1
            const planned = days.filter((d) => d.weekday === n)
            const trains = planned.length > 0
            const done = doneOn(n).length > 0
            // Planned for a past day and not done that day nor elsewhere this week.
            const missed = trains && n < today && !done && !planned.some(doneWhere)
            return (
              <button
                key={n}
                type="button"
                onClick={() => {
                  setWeekday(n)
                  setDayId(null)
                }}
                className={[
                  'relative rounded-full py-1.5 text-center text-xs font-bold uppercase',
                  missed && 'line-through opacity-60',
                  n === weekday
                    ? trains
                      ? 'bg-accent-600 text-white'
                      : 'bg-neutral-900 text-neutral-50'
                    : trains
                      ? 'bg-accent-100 text-accent-700'
                      : 'bg-neutral-100 font-semibold text-neutral-500',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                {n === today ? 'Oggi' : w.slice(0, 3)}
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
                onClick={() => setDayId(d.id)}
                className={
                  d.id === day?.id
                    ? 'relative shrink-0 rounded-full bg-neutral-900 px-3.5 py-1.5 text-xs font-bold text-neutral-50 uppercase'
                    : 'relative shrink-0 rounded-full bg-neutral-100 px-3.5 py-1.5 text-xs font-semibold text-neutral-600 uppercase'
                }
              >
                G{i + 1}
                {doneWhere(d) && <DoneBadge />}
              </button>
            ))}
          </div>
        )
      )}
      <div className="flex items-center justify-end gap-4">
        <button type="button" className="shrink-0 text-xs font-semibold text-neutral-500" disabled={start.isPending} onClick={() => setPicking(true)}>
          Sessione libera
        </button>
        <LogButton className="shrink-0 text-xs font-semibold text-neutral-500" />
      </div>
      {start.error && <p className="text-sm text-red-600">{start.error.message}</p>}
      {picking && <ActivityPicker disabled={start.isPending} onClose={() => setPicking(false)} onPick={(a) => begin(null, a)} />}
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
  // The day the rotation would pick comes first.
  const sorted = [...days].sort((a, b) => Number(b.id === suggestedDayId) - Number(a.id === suggestedDayId))
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 rounded-3xl bg-neutral-50 p-5">
      <div>
        <p className="text-[11px] font-bold tracking-wider text-neutral-500 uppercase">{weekday === today ? 'Oggi' : WEEKDAYS[weekday - 1]}</p>
        <p className="font-display text-4xl leading-none font-extrabold uppercase">Riposo</p>
        <p className="mt-2 text-sm text-neutral-500">
          {past ? 'La scheda non prevedeva allenamento.' : 'La scheda non prevede allenamento. Se vuoi allenarti lo stesso, scegli un giorno:'}
        </p>
      </div>
      {!past && (
        <ul className="no-scrollbar min-h-0 flex-1 space-y-1.5 overflow-y-auto">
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
                    {[d.id === suggestedDayId && 'Il prossimo della scheda', d.weekday && `Previsto ${WEEKDAYS[d.weekday - 1]!.toLowerCase()}`]
                      .filter(Boolean)
                      .join(' · ')}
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
    <span className="absolute -top-1 -right-0.5 flex size-3.5 items-center justify-center rounded-full bg-accent-600 text-[9px] leading-none text-white">
      ✓
    </span>
  )
}

function DayCard({
  day,
  meta: label,
  level,
  place,
  minutes,
  startLabel,
  onStart,
  disabled,
}: {
  day: ProgramDay
  meta: string
  level: Level
  place: Place | null
  minutes?: number
  startLabel: string
  onStart: () => void
  disabled?: boolean
}) {
  const rows = day.exercises.filter((e) => inLevel(e, level))
  const resolved = usePlaceResolver(place)(rows.map((e) => ({ exerciseId: e.exerciseId, name: e.exercise.name })))
  const routines = routinesFor(
    rows.filter((_, i) => !resolved[i]?.missing).map((e) => e.exercise),
    level,
  )
  const meta = [label, minutes && `~${minutes}′`].filter(Boolean).join(' · ')
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 rounded-3xl bg-neutral-50 p-5 ring-1 ring-accent-200">
      <div>
        <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{meta}</p>
        <p className="font-display text-4xl leading-none font-extrabold uppercase">{day.name}</p>
      </div>
      {/* The list takes the room left; a very long day scrolls inside the card. */}
      <ol className="no-scrollbar min-h-0 flex-1 space-y-1.5 overflow-y-auto text-sm">
        {routines && (
          <li className="flex justify-between gap-3 text-neutral-500">
            <span>Riscaldamento</span>
            <span className="shrink-0">~{routineMinutes(routines.warmup)}′</span>
          </li>
        )}
        {rows.map((e, i) => {
          const here = resolved[i]!
          return (
            <li key={e.id} className={here.missing ? 'flex justify-between gap-3 opacity-50' : 'flex justify-between gap-3'}>
              <span className="min-w-0">
                <span className={here.missing ? 'block truncate line-through' : 'block truncate'}>{here.name}</span>
                {here.insteadOf && <span className="block truncate text-xs text-accent-700">al posto di {here.insteadOf}</span>}
                {here.missing && <span className="block truncate text-xs text-amber-600">da saltare: manca l’attrezzatura</span>}
              </span>
              <span className="shrink-0 text-neutral-500">{targetLabel(e)}</span>
            </li>
          )
        })}
        {routines && (
          <li className="flex justify-between gap-3 text-neutral-500">
            <span>Defaticamento</span>
            <span className="shrink-0">~{routineMinutes(routines.cooldown)}′</span>
          </li>
        )}
        {!rows.length && <li className="text-neutral-500">Nessun esercizio in questa versione.</li>}
      </ol>
      <Button className="w-full py-4 text-base" disabled={disabled || !rows.length} onClick={onStart}>
        {startLabel}
      </Button>
    </div>
  )
}
