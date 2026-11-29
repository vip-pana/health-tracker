import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { ask } from '@/web/components/Confirm'
import { ExercisePicker } from '@/web/components/ExercisePicker'
import { Pager, Screen } from '@/web/components/Pager'
import { Sheet } from '@/web/components/Sheet'
import { Button, Input, Loading, TextArea } from '@/web/components/ui'
import { DEFAULT_HOLD_SEC, LEVEL_RANGES } from '@/shared/training'
import { t } from '@/web/lib/i18n'
import { parseDecimal } from '@/web/lib/num'
import { useFadeBelow } from '@/web/lib/fade'
import {
  levelRangeLabel,
  targetLabel,
  useActivateProgram,
  useDeleteProgram,
  useProgram,
  useSaveProgram,
  type Exercise,
  type FullProgram,
  type ProgramDay,
  type ProgramInput,
  weekdayName,
} from '@/web/lib/training'

const w = t.training.program

export const Route = createFileRoute('/allenamento/schede/$id')({ component: ProgramPage })

/*
  A program is read, not a form: one card per day (sideways), each exercise a tappable row.
  Every change happens in a sheet for that one thing (exercise, day, program details) and is
  saved right away; removing anything asks first.
*/
function ProgramPage() {
  const { id } = Route.useParams()
  if (id === 'nuova') return <NewProgram />
  return <ExistingProgram id={Number(id)} />
}

function ExistingProgram({ id }: { id: number }) {
  const { data, isLoading } = useProgram(id)
  if (isLoading) return <Loading />
  if (!data) return <p className="text-sm text-red-600">{w.notFound}</p>
  return <ProgramView full={data} />
}

type Row = ProgramInput['days'][number]['exercises'][number]
type DayInput = ProgramInput['days'][number]

// The whole program as the API wants it, so one edit = one PUT of the program with that change.
function toInput(full: FullProgram): ProgramInput {
  const { program, days } = full
  return {
    name: program.name,
    goal: program.goal,
    weeks: program.weeks,
    notes: program.notes,
    days: days.map((d) => ({
      id: d.id,
      name: d.name,
      weekday: d.weekday,
      exercises: d.exercises.map((e) => ({
        exerciseId: e.exerciseId,
        sets: e.sets,
        repsMin: e.repsMin,
        repsMax: e.repsMax,
        targetLoadKg: e.targetLoadKg,
        targetRpe: e.targetRpe,
        restSec: e.restSec,
        durationMin: e.durationMin,
        distanceKm: e.distanceKm,
        targetPace: e.targetPace,
        hrZone: e.hrZone,
        cardioType: e.cardioType,
        notes: e.notes,
        minLevel: e.minLevel,
        maxLevel: e.maxLevel,
      })),
    })),
  }
}

const defaultsFor = (ex: Exercise): Row => ({
  exerciseId: ex.id,
  minLevel: 1,
  maxLevel: 3,
  ...(ex.kind === 'cardio'
    ? { durationMin: 30 }
    : ex.timed
      ? { sets: 3, repsMin: 30, repsMax: 45, restSec: 45 }
      : { sets: 3, repsMin: 8, repsMax: 12, restSec: 90 }),
})

type Editing = { kind: 'exercise'; day: number; index: number } | { kind: 'add'; day: number } | { kind: 'day'; day: number } | { kind: 'program' } | null

function ProgramView({ full }: { full: FullProgram }) {
  const save = useSaveProgram(full.program.id)
  const [editing, setEditing] = useState<Editing>(null)
  const close = () => setEditing(null)
  // Apply one change to the program and save it; the sheet closes once it's stored.
  const apply = (change: (p: ProgramInput) => ProgramInput) => save.mutateAsync(change(toInput(full))).then(close)
  const changeDay = (day: number, f: (d: DayInput) => DayInput) => apply((p) => ({ ...p, days: p.days.map((d, i) => (i === day ? f(d) : d)) }))
  const { program, days } = full
  // As the cards elsewhere in Allenamento say what they are: one accent line in capitals.
  const meta = [
    program.isActive && t.training.programs.active,
    days.length > 0 && t.training.programs.days(days.length),
    program.weeks && t.training.programs.weeks(program.weeks),
    program.source === 'ai' && t.training.programs.fromCoach,
    program.goal,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <Screen
      title={program.name}
      action={
        <button
          type="button"
          onClick={() => setEditing({ kind: 'program' })}
          className="hit shrink-0 rounded-full bg-neutral-100 px-4 py-2 text-xs font-bold tracking-wide uppercase"
        >
          {w.details}
        </button>
      }
    >
      <div className="-mt-1 flex items-center gap-3 text-[11px] font-bold tracking-wider uppercase">
        <Link to="/allenamento/schede" className="hit shrink-0 text-neutral-500">
          {w.back}
        </Link>
        {meta && <span className="truncate text-accent-600">{meta}</span>}
      </div>
      <Pager
        maxTabs={5}
        pages={[
          ...days.map((d, i) => ({
            key: String(d.id),
            label: d.weekday ? weekdayName(d.weekday, 'short') : d.name,
            content: (
              <DayCard
                day={d}
                onExercise={(index) => setEditing({ kind: 'exercise', day: i, index })}
                onAdd={() => setEditing({ kind: 'add', day: i })}
                onEditDay={() => setEditing({ kind: 'day', day: i })}
              />
            ),
          })),
          {
            key: 'new-day',
            label: '+',
            content: (
              <div className="flex h-full flex-col items-center justify-center gap-3 rounded-3xl bg-neutral-50 p-5 text-center">
                <p className="text-sm text-neutral-500">{w.addDayHint}</p>
                <Button
                  disabled={save.isPending}
                  onClick={() =>
                    apply((p) => ({
                      ...p,
                      days: [...p.days, { id: null, name: w.dayName(String.fromCharCode(65 + p.days.length)), weekday: null, exercises: [] }],
                    }))
                  }
                >
                  {w.addDay}
                </Button>
              </div>
            ),
          },
        ]}
      />
      {save.error && <p className="text-sm text-red-600">{save.error.message}</p>}

      {editing?.kind === 'exercise' && (
        <ExerciseSheet
          entry={days[editing.day]!.exercises[editing.index]!}
          pending={save.isPending}
          onClose={close}
          onSave={(row) => changeDay(editing.day, (d) => ({ ...d, exercises: d.exercises.map((e, i) => (i === editing.index ? { ...e, ...row } : e)) }))}
          onRemove={() =>
            ask(w.removeExercise(days[editing.day]!.exercises[editing.index]!.exercise.name), { confirmLabel: w.remove }).then(
              (ok) => void (ok && changeDay(editing.day, (d) => ({ ...d, exercises: d.exercises.filter((_, i) => i !== editing.index) }))),
            )
          }
        />
      )}
      {editing?.kind === 'add' && (
        <Sheet title={w.addExercise} onClose={close}>
          <ExercisePicker
            placeholder={t.training.searchExercise}
            onPick={(ex) => void changeDay(editing.day, (d) => ({ ...d, exercises: [...d.exercises, defaultsFor(ex)] }))}
          />
          <p className="text-xs text-neutral-500">{w.addHint}</p>
        </Sheet>
      )}
      {editing?.kind === 'day' && (
        <DaySheet
          day={days[editing.day]!}
          canRemove={days.length > 1}
          pending={save.isPending}
          onClose={close}
          onSave={(patch) => changeDay(editing.day, (d) => ({ ...d, ...patch }))}
          onRemove={() =>
            ask(w.deleteDay(days[editing.day]!.name), { message: w.sessionsStay }).then(
              (ok) => void (ok && apply((p) => ({ ...p, days: p.days.filter((_, i) => i !== editing.day) }))),
            )
          }
        />
      )}
      {editing?.kind === 'program' && (
        <ProgramSheet full={full} pending={save.isPending} onClose={close} onSave={(patch) => apply((p) => ({ ...p, ...patch }))} />
      )}
    </Screen>
  )
}

function DayCard({ day, onExercise, onAdd, onEditDay }: { day: ProgramDay; onExercise: (i: number) => void; onAdd: () => void; onEditDay: () => void }) {
  // On short screens the exercises scroll above "+ Esercizio": the bottom edge fades while some are hidden.
  const [list, fade] = useFadeBelow<HTMLOListElement>(`${day.id}-${day.exercises.length}`)
  return (
    <div className="flex h-full flex-col gap-3 rounded-3xl bg-neutral-50 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">
            {day.weekday ? weekdayName(day.weekday) : w.freeDay} · {t.training.exercises(day.exercises.length)}
          </p>
          <p className="line-clamp-2 font-display text-3xl leading-none font-extrabold uppercase">{day.name}</p>
        </div>
        <button type="button" onClick={onEditDay} className="hit shrink-0 rounded-full bg-neutral-100 px-3 py-1.5 text-xs font-semibold text-neutral-600">
          {t.common.edit}
        </button>
      </div>
      <ol ref={list} className="no-scrollbar min-h-0 flex-1 divide-y divide-neutral-200 overflow-y-auto" style={fade}>
        {day.exercises.map((e, i) => {
          const versions = levelRangeLabel(e.minLevel, e.maxLevel)
          return (
            <li key={e.id}>
              <button type="button" onClick={() => onExercise(i)} className="flex w-full items-center justify-between gap-3 py-2.5 text-left">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{e.exercise.name}</span>
                  <span className="block truncate text-xs text-neutral-500">{[targetLabel(e), versions].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="shrink-0 text-neutral-400">›</span>
              </button>
            </li>
          )
        })}
        {!day.exercises.length && <li className="py-3 text-sm text-neutral-500">{w.noExercises}</li>}
      </ol>
      <Button variant="secondary" className="w-full" onClick={onAdd}>
        {w.addExerciseButton}
      </Button>
    </div>
  )
}

// A label that stays on one line, so fields side by side line up.
function Num({
  label,
  value,
  onChange,
  placeholder,
  text,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  text?: boolean
}) {
  return (
    <label className="block min-w-0 space-y-1">
      <span className="block truncate text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">{label}</span>
      <Input
        inputMode={text ? 'text' : 'decimal'}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={text ? '' : 'px-3 text-center'}
      />
    </label>
  )
}

const str = (v: number | string | null | undefined) => (v == null ? '' : String(v))

function ExerciseSheet({
  entry,
  pending,
  onClose,
  onSave,
  onRemove,
}: {
  entry: ProgramDay['exercises'][number]
  pending: boolean
  onClose: () => void
  onSave: (row: Partial<Row>) => Promise<unknown>
  onRemove: () => void
}) {
  const { exercise } = entry
  const cardio = exercise.kind === 'cardio'
  const timed = exercise.timed
  const [v, setV] = useState({
    sets: str(entry.sets),
    repsMin: str(entry.repsMin),
    repsMax: str(entry.repsMax),
    targetLoadKg: str(entry.targetLoadKg),
    restSec: str(entry.restSec),
    durationMin: str(entry.durationMin),
    distanceKm: str(entry.distanceKm),
    targetPace: str(entry.targetPace),
    hrZone: str(entry.hrZone),
    cardioType: str(entry.cardioType),
    notes: str(entry.notes),
    levels: `${entry.minLevel}-${entry.maxLevel}`,
  })
  const set = (k: keyof typeof v) => (value: string) => setV((x) => ({ ...x, [k]: value }))
  const n = (k: keyof typeof v) => parseDecimal(v[k])

  const submit = () =>
    onSave({
      ...(cardio
        ? {
            durationMin: n('durationMin'),
            distanceKm: n('distanceKm'),
            targetPace: v.targetPace.trim() || null,
            hrZone: n('hrZone'),
            cardioType: v.cardioType.trim() || null,
          }
        : { sets: n('sets'), repsMin: n('repsMin'), repsMax: n('repsMax'), targetLoadKg: timed ? null : n('targetLoadKg'), restSec: n('restSec') }),
      notes: v.notes.trim() || null,
      minLevel: Number(v.levels.split('-')[0]),
      maxLevel: Number(v.levels.split('-')[1]),
    }).catch(() => {})

  return (
    <Sheet title={exercise.name} onClose={onClose}>
      <p className="-mt-2 text-xs text-neutral-500">
        {t.labels.kinds[exercise.kind]} · {w.now(targetLabel(entry, { long: true }) || '—')}
      </p>
      {cardio ? (
        <>
          <div className="grid grid-cols-4 gap-2">
            <Num label={w.minutes} value={v.durationMin} onChange={set('durationMin')} />
            <Num label={w.km} value={v.distanceKm} onChange={set('distanceKm')} />
            <Num label={w.pace} value={v.targetPace} onChange={set('targetPace')} placeholder="6:00" text />
            <Num label={w.zone} value={v.hrZone} onChange={set('hrZone')} placeholder="1–5" />
          </div>
          <Num label={w.type} value={v.cardioType} onChange={set('cardioType')} placeholder={w.typePlaceholder} text />
        </>
      ) : (
        <div className={timed ? 'grid grid-cols-4 gap-2' : 'grid grid-cols-5 gap-2'}>
          <Num label={w.sets} value={v.sets} onChange={set('sets')} />
          <Num label={timed ? w.secMin : w.repsMin} value={v.repsMin} onChange={set('repsMin')} placeholder={timed ? String(DEFAULT_HOLD_SEC) : undefined} />
          <Num label={timed ? w.secMax : w.repsMax} value={v.repsMax} onChange={set('repsMax')} />
          {!timed && <Num label={w.kg} value={v.targetLoadKg} onChange={set('targetLoadKg')} placeholder="–" />}
          <Num label={w.restSec} value={v.restSec} onChange={set('restSec')} />
        </div>
      )}
      <label className="block space-y-1">
        <span className="block text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">{w.versions}</span>
        <div className="flex flex-wrap gap-1.5">
          {LEVEL_RANGES.map((r) => {
            const key = `${r.min}-${r.max}`
            return (
              <button
                key={key}
                type="button"
                onClick={() => set('levels')(key)}
                className={
                  v.levels === key
                    ? 'rounded-full bg-accent-600 px-3 py-1.5 text-xs font-bold text-white'
                    : 'rounded-full bg-neutral-100 px-3 py-1.5 text-xs font-semibold text-neutral-600'
                }
              >
                {t.labels.levelRanges[key as keyof typeof t.labels.levelRanges]}
              </button>
            )
          })}
        </div>
      </label>
      <Num label={w.techNotes} value={v.notes} onChange={set('notes')} placeholder={w.techPlaceholder} text />
      <Button className="w-full" disabled={pending} onClick={submit}>
        {t.common.save}
      </Button>
      <button type="button" className="w-full py-1 text-center text-sm text-red-600" disabled={pending} onClick={onRemove}>
        {w.removeFromProgram}
      </button>
    </Sheet>
  )
}

function DaySheet({
  day,
  canRemove,
  pending,
  onClose,
  onSave,
  onRemove,
}: {
  day: ProgramDay
  canRemove: boolean
  pending: boolean
  onClose: () => void
  onSave: (patch: { name: string; weekday: number | null }) => Promise<unknown>
  onRemove: () => void
}) {
  const [name, setName] = useState(day.name)
  const [weekday, setWeekday] = useState<number | null>(day.weekday)
  const chip = (value: number | null, label: string) => (
    <button
      key={label}
      type="button"
      onClick={() => setWeekday(value)}
      className={
        weekday === value
          ? 'rounded-full bg-accent-600 px-3 py-1.5 text-xs font-bold text-white'
          : 'rounded-full bg-neutral-100 px-3 py-1.5 text-xs font-semibold text-neutral-600'
      }
    >
      {label}
    </button>
  )
  return (
    <Sheet title={w.day} onClose={onClose}>
      <Num label={w.name} value={name} onChange={setName} text />
      <div className="space-y-1">
        <p className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">{w.suggestedDay}</p>
        <div className="flex flex-wrap gap-1.5">
          {chip(null, w.anyDay)}
          {[1, 2, 3, 4, 5, 6, 7].map((n) => chip(n, weekdayName(n, 'short')))}
        </div>
      </div>
      <Button className="w-full" disabled={pending || !name.trim()} onClick={() => void onSave({ name: name.trim(), weekday }).catch(() => {})}>
        {t.common.save}
      </Button>
      {canRemove && (
        <button type="button" className="w-full py-1 text-center text-sm text-red-600" disabled={pending} onClick={onRemove}>
          {w.deleteDayButton}
        </button>
      )}
    </Sheet>
  )
}

function ProgramSheet({
  full,
  pending,
  onClose,
  onSave,
}: {
  full: FullProgram
  pending: boolean
  onClose: () => void
  onSave: (patch: Pick<ProgramInput, 'name' | 'goal' | 'weeks' | 'notes'>) => Promise<unknown>
}) {
  const navigate = useNavigate()
  const remove = useDeleteProgram()
  const activate = useActivateProgram()
  const { program } = full
  const [name, setName] = useState(program.name)
  const [goal, setGoal] = useState(program.goal ?? '')
  const [weeks, setWeeks] = useState(str(program.weeks))
  const [notes, setNotes] = useState(program.notes ?? '')
  return (
    <Sheet title={t.training.programs.program} onClose={onClose}>
      <Num label={w.name} value={name} onChange={setName} text />
      <div className="grid grid-cols-[1fr_5.5rem] gap-2">
        <Num label={w.goal} value={goal} onChange={setGoal} placeholder={w.goalPlaceholder} text />
        <Num label={w.weeks} value={weeks} onChange={setWeeks} />
      </div>
      <label className="block space-y-1">
        <span className="block text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">{w.notes}</span>
        <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <Button
        className="w-full"
        disabled={pending || !name.trim()}
        onClick={() => void onSave({ name: name.trim(), goal: goal.trim() || null, weeks: parseDecimal(weeks), notes: notes.trim() || null }).catch(() => {})}
      >
        {t.common.save}
      </Button>
      {!program.isActive && (
        <Button
          variant="secondary"
          className="w-full"
          disabled={activate.isPending}
          onClick={() =>
            activate
              .mutateAsync(program.id)
              .then(onClose)
              .catch(() => {})
          }
        >
          {w.makeActive}
        </Button>
      )}
      <button
        type="button"
        className="w-full py-1 text-center text-sm text-red-600"
        disabled={remove.isPending}
        onClick={() =>
          ask(w.deleteProgram(program.name), { message: w.sessionsDoneStay }).then((ok) => {
            if (!ok) return
            // Leave first: refetching a program that no longer exists would retry for seconds.
            navigate({ to: '/allenamento/schede', replace: true })
            remove.mutate(program.id)
          })
        }
      >
        {w.deleteProgramButton}
      </button>
    </Sheet>
  )
}

// A new program starts from its name and one empty day; everything else is added in the view.
function NewProgram() {
  const navigate = useNavigate()
  const save = useSaveProgram()
  const [name, setName] = useState('')
  const create = () =>
    save
      .mutateAsync({ name: name.trim(), days: [{ name: w.dayName('A'), exercises: [] }] })
      // POST answers with the new program row.
      .then((p) => navigate({ to: '/allenamento/schede/$id', params: { id: String((p as { id: number }).id) }, replace: true }))
      .catch(() => {})
  return (
    <Screen title={w.newTitle}>
      <Panel>
        <Num label={w.name} value={name} onChange={setName} placeholder={w.namePlaceholder} text />
        <p className="text-xs text-neutral-500">{w.newHint}</p>
        {save.error && <p className="text-sm text-red-600">{save.error.message}</p>}
        <Button className="w-full" disabled={!name.trim() || save.isPending} onClick={create}>
          {w.create}
        </Button>
        <Link to="/allenamento/schede" className="block text-center text-sm text-neutral-500">
          {t.common.cancel}
        </Link>
      </Panel>
    </Screen>
  )
}

function Panel({ children }: { children: ReactNode }) {
  return <div className="space-y-3 rounded-3xl bg-neutral-50 p-5">{children}</div>
}
