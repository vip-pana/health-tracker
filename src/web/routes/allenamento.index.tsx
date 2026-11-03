import { ask } from '@/web/components/Confirm'
import { routinesFor } from '@/shared/routines'
import { routineMinutes } from '@/web/components/RoutineCard'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { Screen } from '@/web/components/Pager'
import { Button, Loading, Metric, Segmented } from '@/web/components/ui'
import { Effort } from '@/web/components/Effort'
import { LEVELS, LEVEL_LABELS, PLACE_LABELS, activityOf, inLevel, type ActivityId, type Level, type Place } from '@/shared/training'
import { ActivityPicker } from '@/web/components/ActivityPicker'
import { LogActivity } from '@/web/components/LogActivity'
import { todayISO } from '@/web/lib/diary'
import { WEEKDAYS } from '@/web/lib/plans'
import { targetLabel, useDeleteSession, usePlaceResolver, useStartSession, useTrainingToday, type ProgramDay, type TrainingToday } from '@/web/lib/training'

export const Route = createFileRoute('/allenamento/')({ component: TrainingHome })

type Session = TrainingToday['sessions'][number]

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

  if (isLoading || !data) return <Loading />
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
          <Metric value={new Date(session.createdAt).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })} label="Iniziata alle" />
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
  const s = sessions.at(-1)!
  const kcal = sessions.reduce((sum, x) => sum + (x.kcalEst ?? 0), 0)
  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="space-y-4 rounded-3xl bg-neutral-50 p-5">
        <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">Fatto oggi ✓</p>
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
      <div className="mt-auto flex justify-center gap-6">
        <button type="button" className="py-1 text-sm text-neutral-500" onClick={onAgain}>
          Allenati di nuovo
        </button>
        <LogButton className="py-1 text-sm text-neutral-500" />
      </div>
    </div>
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
  const { program, suggestedDayId, places, estimates, levelMinutes, fatigue } = data
  const days = program!.days
  // After a run of very hard sessions, today starts from the short version.
  const [level, setLevel] = useState<Level>(fatigue ? 1 : 2)
  const [chosenPlace, setPlace] = useState<Place | null>(null)
  const [dayId, setDayId] = useState<number | null>(null)
  const place = chosenPlace ?? (places[0] as Place | undefined) ?? null
  const day = days.find((d) => d.id === (dayId ?? suggestedDayId)) ?? days[0]
  // mutateAsync, not mutate's onSuccess: once the session exists this card unmounts (the page
  // switches to "In corso") and a per-call onSuccess would never fire.
  const [picking, setPicking] = useState(false)
  const begin = (programDayId: number | null, activity?: ActivityId) =>
    start
      .mutateAsync({ date, programDayId, level, place, activity })
      .then((s) => navigate({ to: '/allenamento/sessione/$id', params: { id: String(s.id) } }))
      .catch(() => {})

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
      {day && (
        <DayCard
          day={day}
          suggested={day.id === suggestedDayId}
          level={level}
          place={place}
          minutes={estimates[day.id]?.[level]}
          onStart={() => begin(day.id)}
          disabled={start.isPending}
        />
      )}
      {/* Other days: a tap swaps the card, no expanding lists. */}
      <div className="flex items-center gap-2 overflow-x-auto">
        {days.length > 1 &&
          days.map((d, i) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setDayId(d.id)}
              className={
                d.id === day?.id
                  ? 'shrink-0 rounded-full bg-neutral-900 px-3.5 py-1.5 text-xs font-bold text-neutral-50 uppercase'
                  : 'shrink-0 rounded-full bg-neutral-100 px-3.5 py-1.5 text-xs font-semibold text-neutral-600 uppercase'
              }
            >
              {d.weekday ? WEEKDAYS[d.weekday - 1]!.slice(0, 3) : `G${i + 1}`}
            </button>
          ))}
        <button type="button" className="ml-auto shrink-0 text-xs font-semibold text-neutral-500" disabled={start.isPending} onClick={() => setPicking(true)}>
          Sessione libera
        </button>
        <LogButton className="shrink-0 text-xs font-semibold text-neutral-500" />
      </div>
      {start.error && <p className="text-sm text-red-600">{start.error.message}</p>}
      {picking && <ActivityPicker disabled={start.isPending} onClose={() => setPicking(false)} onPick={(a) => begin(null, a)} />}
    </>
  )
}

function DayCard({
  day,
  suggested,
  level,
  place,
  minutes,
  onStart,
  disabled,
}: {
  day: ProgramDay
  suggested: boolean
  level: Level
  place: Place | null
  minutes?: number
  onStart: () => void
  disabled?: boolean
}) {
  const rows = day.exercises.filter((e) => inLevel(e, level))
  const resolved = usePlaceResolver(place)(rows.map((e) => ({ exerciseId: e.exerciseId, name: e.exercise.name })))
  const routines = routinesFor(
    rows.filter((_, i) => !resolved[i]?.missing).map((e) => e.exercise),
    level,
  )
  const meta = [suggested ? 'Consigliato oggi' : day.weekday && WEEKDAYS[day.weekday - 1], minutes && `~${minutes}′`].filter(Boolean).join(' · ')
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
        Inizia
      </Button>
    </div>
  )
}
