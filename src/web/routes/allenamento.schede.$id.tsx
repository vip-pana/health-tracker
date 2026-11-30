import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState, type Dispatch, type PointerEvent, type ReactNode, type SetStateAction } from 'react'
import { ask } from '@/web/components/Confirm'
import { ExerciseThumb } from '@/web/components/ExerciseMedia'
import { ExercisePicker } from '@/web/components/ExercisePicker'
import { IconClock, IconDumbbell } from '@/web/components/icons'
import { Screen } from '@/web/components/Pager'
import { Sheet } from '@/web/components/Sheet'
import { RangeStepper, Stepper } from '@/web/components/Stepper'
import { Button, Input, Loading, PillSelect, TextArea } from '@/web/components/ui'
import { DEFAULT_HOLD_SEC, LEVELS, defaultPrescription, estimateMinutes, inLevel, programEntries, toggleLevel, type Level } from '@/shared/training'
import { t } from '@/web/lib/i18n'
import { numText, parseDecimal } from '@/web/lib/num'
import { useFadeBelow } from '@/web/lib/fade'
import {
  capitalize,
  levelRangeLabel,
  muscleLabel,
  programToInput,
  targetLabel,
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
  A program is read, not a form: the week on top (one chip per day of the program), the chosen day
  as one card listing its exercises for one version (Corto/Medio/Lungo, picked as in Oggi), each a
  tappable row. Every change happens in a sheet for that one thing (exercise, day, program details)
  and is saved right away; removing anything asks first. "Ordina" turns the list into handles.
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
type Entry = ProgramDay['exercises'][number]
// What a row shows of its exercise; a catalog exercise (Cambia) has the same fields.
type ExerciseInfo = Pick<Exercise, 'id' | 'name' | 'kind' | 'timed' | 'compound' | 'media' | 'muscles'>

const newRow = (ex: ExerciseInfo): Row => ({ exerciseId: ex.id, minLevel: 1, maxLevel: 3, ...defaultPrescription(ex) })
const letter = (i: number) => String.fromCharCode(65 + i)
// The day's main muscle groups (or cardio), as the add sheet's chips name them.
const groupOf = (e: Pick<Exercise, 'kind' | 'muscles'>) => (e.kind === 'cardio' ? 'cardio' : (e.muscles[0] ?? ''))
const restText = (sec: number) => (sec >= 120 && sec % 60 === 0 ? `${sec / 60}′` : `${sec}″`)

type Editing = { kind: 'exercise'; day: number; index: number } | { kind: 'add'; day: number } | { kind: 'day'; day: number } | null

function ProgramView({ full }: { full: FullProgram }) {
  const save = useSaveProgram(full.program.id)
  const [editing, setEditing] = useState<Editing>(null)
  const [selected, setSelected] = useState(0)
  const [level, setLevel] = useState<Level>(2)
  // While "Ordina" is on: the chosen day's rows by their index, in the new order (saved with "Fatto").
  const [order, setOrder] = useState<number[] | null>(null)
  const close = () => setEditing(null)
  // Apply one change to the program and save it; then the sheet closes (or `after` runs, once the program is reloaded).
  const apply = (change: (p: ProgramInput) => ProgramInput, after: () => void = close) => save.mutateAsync(change(programToInput(full))).then(after)
  const changeDay = (day: number, f: (d: DayInput) => DayInput, after?: () => void) =>
    apply((p) => ({ ...p, days: p.days.map((d, i) => (i === day ? f(d) : d)) }), after)
  const { program, days } = full
  const index = Math.min(selected, days.length - 1)
  const day = days[index]!
  // As the cards elsewhere in Allenamento say what they are: one accent line in capitals.
  const meta = [
    program.isActive && t.training.programs.active,
    program.weeks && t.training.programs.weeks(program.weeks),
    program.source === 'ai' && t.training.programs.fromCoach,
    program.goal,
  ]
    .filter(Boolean)
    .join(' · ')

  const addDay = (weekday: number | null) =>
    apply(
      (p) => ({ ...p, days: [...p.days, { id: null, name: w.dayName(letter(p.days.length)), weekday, exercises: [] }] }),
      () => setSelected(days.length),
    ).catch(() => {})
  const finishOrder = () => {
    const changed = order && order.some((n, i) => n !== i)
    if (!changed) return setOrder(null)
    void changeDay(
      index,
      (d) => ({ ...d, exercises: order.map((i) => d.exercises[i]!) }),
      () => setOrder(null),
    ).catch(() => {})
  }

  return (
    <Screen
      title={program.name}
      action={
        // While reordering, "Fatto" is at the bottom of the card and nothing else is up here.
        order ? null : (
          // Name, goal, weeks and notes have a page of their own (read, then "Modifica"): in a sheet the notes were unreadable.
          <Link
            to="/allenamento/schede/$id/dettagli"
            params={{ id: String(program.id) }}
            className="hit shrink-0 rounded-full bg-neutral-100 px-4 py-2 text-xs font-bold tracking-wide uppercase"
          >
            {w.details}
          </Link>
        )
      }
    >
      <div className="-mt-1 flex items-center gap-3 text-[11px] font-bold tracking-wider uppercase">
        <Link to="/allenamento/schede" className="hit shrink-0 text-neutral-500">
          {w.back}
        </Link>
        {meta && <span className="truncate text-accent-600">{meta}</span>}
      </div>
      <DayStrip days={days} selected={index} onSelect={setSelected} onAdd={addDay} disabled={!!order || save.isPending} />
      {order ? (
        <ReorderCard day={day} order={order} onOrder={setOrder} onDone={finishOrder} pending={save.isPending} />
      ) : (
        <DayCard
          day={day}
          level={level}
          onLevel={setLevel}
          onExercise={(i) => setEditing({ kind: 'exercise', day: index, index: i })}
          onAdd={() => setEditing({ kind: 'add', day: index })}
          onEditDay={() => setEditing({ kind: 'day', day: index })}
          onReorder={() => setOrder(day.exercises.map((_, i) => i))}
        />
      )}
      {save.error && <p className="text-sm text-red-600">{save.error.message}</p>}

      {editing?.kind === 'exercise' && days[editing.day]?.exercises[editing.index] && (
        <ExerciseSheet
          key={`${editing.day}-${editing.index}`}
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
        <AddSheet
          day={days[editing.day]!}
          onClose={close}
          // In the program with what suits it, then straight into its sheet to adjust.
          onPick={(ex) => {
            if (save.isPending) return
            const at = days[editing.day]!.exercises.length
            void changeDay(
              editing.day,
              (d) => ({ ...d, exercises: [...d.exercises, newRow(ex)] }),
              () => setEditing({ kind: 'exercise', day: editing.day, index: at }),
            ).catch(() => {})
          }}
        />
      )}
      {editing?.kind === 'day' && (
        <DaySheet
          day={days[editing.day]!}
          letter={letter(editing.day)}
          taken={days.flatMap((d, i) => (i !== editing.day && d.weekday ? [{ weekday: d.weekday, letter: letter(i), name: d.name }] : []))}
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
    </Screen>
  )
}

/*
  The program's days on top. When every day has its own weekday it is the week, Monday to Sunday:
  a day of the program shows its letter, a free weekday a "+" that adds a day there. Otherwise (days
  with no weekday, or two on the same one) one chip per day, in program order, and a "+" at the end.
*/
function DayStrip({
  days,
  selected,
  onSelect,
  onAdd,
  disabled,
}: {
  days: ProgramDay[]
  selected: number
  onSelect: (i: number) => void
  onAdd: (weekday: number | null) => void
  disabled: boolean
}) {
  const weekly = days.every((d) => d.weekday) && new Set(days.map((d) => d.weekday)).size === days.length
  const chip = (key: string | number, top: string, main: string, state: 'on' | 'day' | 'free', onClick: () => void, label: string) => (
    <button
      key={key}
      type="button"
      aria-label={label}
      aria-pressed={state === 'on'}
      disabled={disabled}
      onClick={onClick}
      className={`flex min-w-11 flex-col items-center rounded-xl px-1 pt-1.5 pb-1 text-[10px] font-bold tracking-wide uppercase transition disabled:opacity-60 short:pt-1 short:pb-0.5 ${
        state === 'on' ? 'bg-accent-600 text-white' : state === 'day' ? 'bg-accent-100 text-accent-700' : 'bg-neutral-50 text-neutral-400'
      }`}
    >
      {top}
      <span className={`font-display text-lg leading-tight font-extrabold short:text-base ${state === 'free' ? 'text-neutral-400' : ''}`}>{main}</span>
    </button>
  )
  if (weekly)
    return (
      <div className="grid shrink-0 grid-cols-7 gap-1">
        {[1, 2, 3, 4, 5, 6, 7].map((n) => {
          const i = days.findIndex((d) => d.weekday === n)
          const short = weekdayName(n, 'short').replace('.', '')
          return i >= 0
            ? chip(n, short, letter(i), i === selected ? 'on' : 'day', () => onSelect(i), days[i]!.name)
            : chip(n, short, '+', 'free', () => onAdd(n), w.addDayOn(weekdayName(n)))
        })}
      </div>
    )
  return (
    <div className="-mx-4 no-scrollbar flex shrink-0 gap-1 overflow-x-auto px-4">
      {days.map((d, i) =>
        chip(
          d.id,
          d.weekday ? weekdayName(d.weekday, 'short').replace('.', '') : '\u00a0',
          letter(i),
          i === selected ? 'on' : 'day',
          () => onSelect(i),
          d.name,
        ),
      )}
      {chip('new', '\u00a0', '+', 'free', () => onAdd(null), w.addDay)}
    </div>
  )
}

function DayCard({
  day,
  level,
  onLevel,
  onExercise,
  onAdd,
  onEditDay,
  onReorder,
}: {
  day: ProgramDay
  level: Level
  onLevel: (level: Level) => void
  onExercise: (i: number) => void
  onAdd: () => void
  onEditDay: () => void
  onReorder: () => void
}) {
  // On short screens the exercises scroll above the buttons: the bottom edge fades while some are hidden.
  const [list, fade] = useFadeBelow<HTMLOListElement>(`${day.id}-${day.exercises.length}-${level}`)
  const kinds = new Map(day.exercises.map((e) => [e.exerciseId, e.exercise.kind]))
  const minutes = Object.fromEntries(LEVELS.map((l) => [l.value, estimateMinutes(day, kinds, l.value)])) as Record<Level, number>
  const inThis = day.exercises.filter((e) => inLevel(e, level)).length
  // The minutes of each version in its menu, only when they tell the versions apart (as in Oggi).
  const showMinutes = day.exercises.length > 0 && new Set(LEVELS.map((l) => minutes[l.value])).size > 1
  const meta = [day.weekday ? weekdayName(day.weekday) : w.freeDay, t.training.exercises(inThis), inThis && `~${minutes[level]}′`].filter(Boolean).join(' · ')
  const entries = programEntries(day.exercises, level)
  let n = 0
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 rounded-3xl bg-neutral-50 p-5 short:gap-2 short:p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-bold tracking-wider text-accent-600 uppercase">{meta}</p>
          <p className="line-clamp-2 font-display text-3xl leading-none font-extrabold uppercase short:line-clamp-1 short:text-2xl">{day.name}</p>
        </div>
        <button type="button" onClick={onEditDay} className="hit shrink-0 rounded-full bg-neutral-100 px-3 py-1.5 text-xs font-semibold text-neutral-600">
          {t.common.edit}
        </button>
      </div>
      <ol ref={list} className="no-scrollbar min-h-0 flex-1 divide-y divide-neutral-200 overflow-y-auto" style={fade}>
        {entries.map((entry) => {
          const shown = entry.current ?? entry.members[0]!
          const e = shown.row
          const number = entry.current ? ++n : null
          return (
            <li key={e.id} className={entry.current ? '' : 'opacity-40'}>
              <button type="button" onClick={() => onExercise(shown.index)} className="flex w-full items-center gap-3 py-2 text-left">
                <span className="w-4 shrink-0 text-center text-xs font-bold text-neutral-400 tabular-nums">{number ?? ''}</span>
                <ExerciseThumb media={e.exercise.media} className="size-10" fallback={<IconDumbbell className="size-5 text-neutral-400" />} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-neutral-900">{e.exercise.name}</span>
                  <span className="block truncate text-xs text-neutral-500">{entryDetail(entry)}</span>
                </span>
                <span className="shrink-0 font-display text-lg font-bold text-neutral-900 tabular-nums">{targetLabel(e, { brief: true })}</span>
              </button>
            </li>
          )
        })}
        {!day.exercises.length && <li className="py-3 text-sm text-neutral-500">{w.noExercises}</li>}
      </ol>
      {/* As at the bottom of Oggi's day card: the length opens its menu upwards; then add and reorder. */}
      <div className="flex items-center gap-2">
        <PillSelect<Level>
          size="sm"
          up
          icon={<IconClock />}
          label={t.training.home.version}
          value={level}
          options={LEVELS.map((l) => ({ value: l.value, label: t.labels.levels[l.value], detail: showMinutes ? `~${minutes[l.value]}′` : undefined }))}
          onChange={onLevel}
        />
        <Button variant="secondary" className="min-w-0 flex-1 px-3 short:py-2.5" onClick={onAdd}>
          {w.addExerciseButton}
        </Button>
        <Button
          variant="secondary"
          aria-label={w.reorderLabel}
          title={w.reorderLabel}
          className="shrink-0 px-4 short:py-2.5"
          disabled={day.exercises.length < 2}
          onClick={onReorder}
        >
          ⇅
        </Button>
      </div>
    </div>
  )
}

// The small line under an exercise: its muscle (or the run's type and zone), load and rest; the values of
// each version when the exercise changes with it (15′ / 25′ / 35′); the versions it is in when not in this one.
function entryDetail(entry: ReturnType<typeof programEntries<Entry>>[number]): ReactNode {
  const e = (entry.current ?? entry.members[0]!).row
  if (!entry.current) {
    const min = Math.min(...entry.members.map((m) => m.row.minLevel))
    const max = Math.max(...entry.members.map((m) => m.row.maxLevel))
    return levelRangeLabel(min, max)
  }
  const cardio = e.exercise.kind === 'cardio'
  const head = cardio
    ? [e.cardioType, e.hrZone && `Z${e.hrZone}`, e.targetPace].filter(Boolean).join(' · ')
    : [
        e.exercise.muscles[0] && capitalize(muscleLabel(e.exercise.muscles[0])),
        e.targetLoadKg && `${numText(e.targetLoadKg)} kg`,
        e.restSec && `${w.restShort} ${restText(e.restSec)}`,
      ]
        .filter(Boolean)
        .join(' · ')
  const own = levelRangeLabel(e.minLevel, e.maxLevel)
  if (entry.members.length < 2) return [head, own].filter(Boolean).join(' · ')
  return (
    <>
      {head && `${head} · `}
      {entry.members.map((m, i) => (
        <span key={m.row.id}>
          {i > 0 && ' / '}
          <span className={m === entry.current ? 'font-semibold text-neutral-900' : ''}>{targetLabel(m.row, { brief: true })}</span>
        </span>
      ))}
    </>
  )
}

/*
  "Ordina": every row of the day (all versions: the order is one), each with a handle to drag and
  arrows for who doesn't drag (VoiceOver). The new order is kept here and saved with "Fatto", at the
  bottom of the card where the buttons of the day are.
*/
function ReorderCard({
  day,
  order,
  onOrder,
  onDone,
  pending,
}: {
  day: ProgramDay
  order: number[]
  onOrder: Dispatch<SetStateAction<number[] | null>>
  onDone: () => void
  pending: boolean
}) {
  const [drag, setDrag] = useState<{ at: number; y0: number; dy: number; h: number } | null>(null)
  const move = (from: number, to: number) =>
    onOrder((prev) => {
      const next = [...(prev ?? order)]
      next.splice(to, 0, next.splice(from, 1)[0]!)
      return next
    })
  const down = (e: PointerEvent<HTMLButtonElement>, at: number) => {
    // Keeps the moves coming to the handle while the finger leaves it.
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // A pointer the browser no longer tracks: the drag still works while over the handle.
    }
    const h = e.currentTarget.closest('li')?.getBoundingClientRect().height ?? 52
    setDrag({ at, y0: e.clientY, dy: 0, h })
  }
  // Past half a row the dragged row swaps with its neighbour, and the offset starts again from there.
  const moveTo = (e: PointerEvent<HTMLButtonElement>) => {
    if (!drag) return
    let { at, y0 } = drag
    let dy = e.clientY - y0
    while (dy > drag.h / 2 && at < order.length - 1) {
      move(at, at + 1)
      at++
      y0 += drag.h
      dy -= drag.h
    }
    while (dy < -drag.h / 2 && at > 0) {
      move(at, at - 1)
      at--
      y0 -= drag.h
      dy += drag.h
    }
    setDrag({ ...drag, at, y0, dy })
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 rounded-3xl bg-neutral-50 p-5">
      <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{w.reorderHint}</p>
      <p className="line-clamp-1 font-display text-3xl leading-none font-extrabold uppercase">{day.name}</p>
      <ol className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
        {order.map((i, at) => {
          const e = day.exercises[i]!
          const dragging = drag?.at === at
          return (
            <li
              key={e.id}
              className={`relative flex items-center gap-2 border-b border-neutral-200 py-1.5 last:border-b-0 ${dragging ? 'z-10 rounded-2xl border-transparent bg-neutral-100 shadow-xl' : ''}`}
              style={dragging ? { transform: `translateY(${drag.dy}px)` } : undefined}
            >
              <button
                type="button"
                aria-label={w.dragHandle(e.exercise.name)}
                className={`flex h-10 w-8 shrink-0 cursor-grab touch-none items-center justify-center text-lg tracking-[-0.2em] ${dragging ? 'text-accent-600' : 'text-neutral-400'}`}
                onPointerDown={(ev) => down(ev, at)}
                onPointerMove={moveTo}
                onPointerUp={() => setDrag(null)}
                onPointerCancel={() => setDrag(null)}
              >
                ⋮⋮
              </button>
              <ExerciseThumb media={e.exercise.media} className="size-10" fallback={<IconDumbbell className="size-5 text-neutral-400" />} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-neutral-900">{e.exercise.name}</span>
                {levelRangeLabel(e.minLevel, e.maxLevel) && (
                  <span className="block truncate text-xs text-neutral-500">{levelRangeLabel(e.minLevel, e.maxLevel)}</span>
                )}
              </span>
              <span className="flex shrink-0">
                <button
                  type="button"
                  aria-label={w.moveUp(e.exercise.name)}
                  disabled={at === 0}
                  onClick={() => move(at, at - 1)}
                  className="flex size-9 items-center justify-center text-neutral-500 disabled:opacity-20"
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={w.moveDown(e.exercise.name)}
                  disabled={at === order.length - 1}
                  onClick={() => move(at, at + 1)}
                  className="flex size-9 items-center justify-center text-neutral-500 disabled:opacity-20"
                >
                  ↓
                </button>
              </span>
            </li>
          )
        })}
      </ol>
      <Button className="w-full short:py-2.5" disabled={pending} onClick={onDone}>
        {w.done}
      </Button>
    </div>
  )
}

// Field caption: on one line, so fields side by side line up.
function Caption({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <span className="mb-1 flex items-baseline justify-between gap-2">
      <span className="truncate text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">{children}</span>
      {aside && <span className="shrink-0 text-xs text-neutral-500">{aside}</span>}
    </span>
  )
}

function Choice({ on, onClick, wide, children }: { on: boolean; onClick: () => void; wide?: boolean; children: ReactNode }) {
  // `wide`: the chips share the whole row (one column each).
  const size = wide ? 'px-1 py-2' : 'px-3 py-1.5'
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`rounded-full text-xs whitespace-nowrap ${size} ${on ? 'bg-accent-600 font-bold text-white' : 'bg-neutral-100 font-semibold text-neutral-600'}`}
    >
      {children}
    </button>
  )
}

const RESTS = [45, 60, 90, 120, 180]
const str = (v: number | null | undefined) => numText(v)

function ExerciseSheet({
  entry,
  pending,
  onClose,
  onSave,
  onRemove,
}: {
  entry: Entry
  pending: boolean
  onClose: () => void
  onSave: (row: Partial<Row>) => Promise<unknown>
  onRemove: () => void
}) {
  // "Cambia" swaps the exercise here; it is saved with the rest.
  const [exercise, setExercise] = useState<ExerciseInfo>({ ...entry.exercise, id: entry.exerciseId })
  const [swapping, setSwapping] = useState(false)
  const fields = (r: Partial<Row>) => ({
    sets: str(r.sets),
    repsMin: str(r.repsMin),
    repsMax: str(r.repsMax),
    targetLoadKg: str(r.targetLoadKg),
    restSec: str(r.restSec),
    durationMin: str(r.durationMin),
    distanceKm: str(r.distanceKm),
    targetPace: r.targetPace ?? '',
    hrZone: r.hrZone ?? null,
    cardioType: r.cardioType ?? '',
  })
  const [v, setV] = useState(fields(entry))
  const [notes, setNotes] = useState(entry.notes ?? '')
  const [levels, setLevels] = useState({ minLevel: entry.minLevel, maxLevel: entry.maxLevel })
  const [customRest, setCustomRest] = useState(entry.restSec != null && !RESTS.includes(entry.restSec))
  const set = (k: keyof typeof v) => (value: string) => setV((x) => ({ ...x, [k]: value }))
  const n = (k: keyof typeof v) => parseDecimal(String(v[k] ?? ''))
  const cardio = exercise.kind === 'cardio'
  const timed = !!exercise.timed

  const swap = (ex: Exercise) => {
    // Another kind of work (a run for a lift, a hold for reps) starts from what suits it; otherwise the numbers stay.
    const same = (ex.kind === 'cardio') === cardio && !!ex.timed === timed
    if (!same) {
      setV(fields(defaultPrescription(ex)))
      setCustomRest(false)
    }
    setExercise(ex)
    setSwapping(false)
  }

  const submit = () =>
    onSave({
      exerciseId: exercise.id,
      ...(cardio
        ? {
            sets: null,
            repsMin: null,
            repsMax: null,
            targetLoadKg: null,
            restSec: null,
            durationMin: n('durationMin'),
            distanceKm: n('distanceKm'),
            targetPace: v.targetPace.trim() || null,
            hrZone: v.hrZone,
            cardioType: v.cardioType.trim() || null,
          }
        : {
            sets: n('sets'),
            repsMin: n('repsMin'),
            repsMax: n('repsMax'),
            targetLoadKg: timed ? null : n('targetLoadKg'),
            restSec: n('restSec'),
            durationMin: null,
            distanceKm: null,
            targetPace: null,
            hrZone: null,
            cardioType: null,
          }),
      notes: notes.trim() || null,
      ...levels,
    }).catch(() => {})

  return (
    <Sheet title={swapping ? w.swapTitle : exercise.name} onClose={onClose}>
      {swapping ? (
        <>
          <p className="-mt-1 text-xs text-neutral-500">{w.swapHint(entry.exercise.name)}</p>
          <ExercisePicker placeholder={t.training.searchExercise} browse={{ group: groupOf(exercise), exclude: [exercise.id] }} onPick={swap} />
          <Button variant="secondary" className="w-full" onClick={() => setSwapping(false)}>
            {w.backToExercise}
          </Button>
        </>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <ExerciseThumb media={exercise.media} className="size-16" fallback={<IconDumbbell className="size-6 text-neutral-400" />} />
            <p className="min-w-0 flex-1 text-xs text-neutral-500">
              {[t.labels.kinds[exercise.kind], exercise.muscles.map((m) => muscleLabel(m)).join(', ')].filter(Boolean).join(' · ')}
            </p>
            <button
              type="button"
              onClick={() => setSwapping(true)}
              className="hit shrink-0 rounded-full bg-neutral-100 px-3 py-1.5 text-xs font-bold tracking-wide text-accent-700 uppercase"
            >
              {w.swap}
            </button>
          </div>
          {cardio ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Stepper label={w.minutes} value={v.durationMin} onChange={set('durationMin')} step={5} small />
                <Stepper label={w.km} value={v.distanceKm} onChange={set('distanceKm')} step={0.5} small />
              </div>
              <div>
                <Caption>{w.zone}</Caption>
                <div className="flex flex-wrap gap-1.5">
                  <Choice on={v.hrZone == null} onClick={() => setV((x) => ({ ...x, hrZone: null }))}>
                    –
                  </Choice>
                  {[1, 2, 3, 4, 5].map((z) => (
                    <Choice key={z} on={v.hrZone === z} onClick={() => setV((x) => ({ ...x, hrZone: z }))}>
                      Z{z}
                    </Choice>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-[1fr_2fr] gap-2">
                <label className="block min-w-0">
                  <Caption>{w.pace}</Caption>
                  <Input value={v.targetPace} placeholder="6:00" onChange={(e) => set('targetPace')(e.target.value)} className="px-3 text-center" />
                </label>
                <label className="block min-w-0">
                  <Caption>{w.type}</Caption>
                  <Input value={v.cardioType} placeholder={w.typePlaceholder} onChange={(e) => set('cardioType')(e.target.value)} />
                </label>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-[2fr_3fr] gap-2">
                <Stepper label={w.sets} value={v.sets} onChange={set('sets')} step={1} max={20} small />
                <RangeStepper
                  label={timed ? w.seconds : w.reps}
                  min={v.repsMin || (timed ? String(DEFAULT_HOLD_SEC) : '')}
                  max={v.repsMax}
                  onChange={(lo, hi) => setV((x) => ({ ...x, repsMin: lo, repsMax: hi }))}
                  step={timed ? 5 : 1}
                  limit={600}
                />
              </div>
              <div>
                <Caption>{w.rest}</Caption>
                <div className="grid auto-cols-fr grid-flow-col gap-1.5">
                  {RESTS.map((s) => (
                    <Choice
                      key={s}
                      wide
                      on={!customRest && n('restSec') === s}
                      onClick={() => {
                        setCustomRest(false)
                        set('restSec')(String(s))
                      }}
                    >
                      {restText(s)}
                    </Choice>
                  ))}
                  <Choice wide on={customRest} onClick={() => setCustomRest(true)}>
                    {w.restOther}
                  </Choice>
                </div>
                {customRest && (
                  <div className="mt-2">
                    <Stepper label={w.restSeconds} value={v.restSec} onChange={set('restSec')} step={15} max={900} small />
                  </div>
                )}
              </div>
              {!timed && <Stepper label={w.load} value={v.targetLoadKg} onChange={set('targetLoadKg')} step={2.5} small />}
            </>
          )}
          <div>
            <Caption aside={levelRangeLabel(levels.minLevel, levels.maxLevel) || t.labels.levelRanges['1-3']}>{w.versions}</Caption>
            <div className="grid grid-cols-3 gap-1.5">
              {LEVELS.map((l) => {
                const on = inLevel(levels, l.value)
                return (
                  <button
                    key={l.value}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setLevels(toggleLevel(levels, l.value))}
                    className={`rounded-xl py-2 text-xs font-bold ${on ? 'bg-accent-100 text-accent-700 ring-2 ring-accent-600 ring-inset' : 'bg-neutral-100 text-neutral-500'}`}
                  >
                    {t.labels.levels[l.value]}
                  </button>
                )
              })}
            </div>
          </div>
          <label className="block">
            <Caption>{w.techNotes}</Caption>
            <TextArea value={notes} placeholder={w.techPlaceholder} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <Button className="w-full" disabled={pending} onClick={submit}>
            {t.common.save}
          </Button>
          <button type="button" className="w-full py-1 text-center text-sm text-red-600" disabled={pending} onClick={onRemove}>
            {w.removeFromProgram}
          </button>
        </>
      )}
    </Sheet>
  )
}

// Search, or browse the catalog by muscle starting from the first group the day doesn't train yet.
function AddSheet({ day, onClose, onPick }: { day: ProgramDay; onClose: () => void; onPick: (ex: Exercise) => void }) {
  const covered = new Set(day.exercises.map((e) => groupOf(e.exercise)))
  const missing = Object.keys(t.training.muscles).find((m) => !covered.has(m))
  return (
    <Sheet title={w.addTo(day.name)} onClose={onClose}>
      <ExercisePicker placeholder={t.training.searchExercise} browse={{ group: missing, exclude: day.exercises.map((e) => e.exerciseId) }} onPick={onPick} />
    </Sheet>
  )
}

function DaySheet({
  day,
  letter: own,
  taken,
  canRemove,
  pending,
  onClose,
  onSave,
  onRemove,
}: {
  day: ProgramDay
  letter: string
  // Weekdays the other days of the program already have: still allowed, but said plainly.
  taken: { weekday: number; letter: string; name: string }[]
  canRemove: boolean
  pending: boolean
  onClose: () => void
  onSave: (patch: { name: string; weekday: number | null }) => Promise<unknown>
  onRemove: () => void
}) {
  const [name, setName] = useState(day.name)
  const [weekday, setWeekday] = useState<number | null>(day.weekday)
  const clash = taken.find((d) => d.weekday === weekday)
  return (
    <Sheet title={w.day} onClose={onClose}>
      <label className="block">
        <Caption>{w.name}</Caption>
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div>
        <Caption>{w.suggestedDay}</Caption>
        {/* The week as on top of the page: this day in the accent, the other days of the program tinted with
            their letter, free weekdays empty; under it, which days are taken and by what. */}
        <div className="grid grid-cols-7 gap-1">
          {[1, 2, 3, 4, 5, 6, 7].map((n) => {
            const other = taken.find((d) => d.weekday === n)
            const on = weekday === n
            return (
              <button
                key={n}
                type="button"
                aria-pressed={on}
                aria-label={`${weekdayName(n)}: ${other ? w.takenBy(other.name) : w.free}`}
                onClick={() => setWeekday(on ? null : n)}
                className={`flex flex-col items-center rounded-xl pt-1.5 pb-1 text-[10px] font-bold tracking-wide uppercase transition ${
                  on
                    ? `bg-accent-600 text-white ${other ? 'ring-2 ring-amber-500 ring-offset-2 ring-offset-neutral-50' : ''}`
                    : other
                      ? 'bg-accent-100 text-accent-700'
                      : 'bg-neutral-100 text-neutral-500'
                }`}
              >
                {weekdayName(n, 'short').replace('.', '')}
                <span className="font-display text-lg leading-tight font-extrabold">
                  {on && other ? `${own}+${other.letter}` : on ? own : other ? other.letter : '–'}
                </span>
              </button>
            )
          })}
        </div>
        <button
          type="button"
          aria-pressed={weekday === null}
          onClick={() => setWeekday(null)}
          className={`mt-2 w-full rounded-full py-2 text-xs ${weekday === null ? 'bg-accent-600 font-bold text-white' : 'bg-neutral-100 font-semibold text-neutral-600'}`}
        >
          {w.anyDay}
        </button>
        {clash && <p className="mt-2 text-xs font-medium text-amber-600">{w.weekdayTaken(weekdayName(clash.weekday), clash.name)}</p>}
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
      <div className="space-y-3 rounded-3xl bg-neutral-50 p-5">
        <label className="block">
          <Caption>{w.name}</Caption>
          <Input value={name} placeholder={w.namePlaceholder} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="text-xs text-neutral-500">{w.newHint}</p>
        {save.error && <p className="text-sm text-red-600">{save.error.message}</p>}
        <Button className="w-full" disabled={!name.trim() || save.isPending} onClick={create}>
          {w.create}
        </Button>
        <Link to="/allenamento/schede" className="block text-center text-sm text-neutral-500">
          {t.common.cancel}
        </Link>
      </div>
    </Screen>
  )
}
