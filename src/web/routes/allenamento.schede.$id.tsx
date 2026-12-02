import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState, type Dispatch, type PointerEvent, type ReactNode, type SetStateAction } from 'react'
import { ask } from '@/web/components/Confirm'
import { ExerciseThumb } from '@/web/components/ExerciseMedia'
import { ExercisePicker } from '@/web/components/ExercisePicker'
import { IconClock, IconDumbbell, IconList, IconPencil, IconSparkle, IconTrash } from '@/web/components/icons'
import { Screen } from '@/web/components/Pager'
import { ActiveDuration, WeeksSheet } from '@/web/components/ActiveDuration'
import { Sheet } from '@/web/components/Sheet'
import { RangeStepper, Stepper } from '@/web/components/Stepper'
import { ActionMenu, Button, Field, Input, Loading, PillSelect, TextArea } from '@/web/components/ui'
import { drillMedia, routinesFor, type Routine } from '@/shared/routines'
import {
  DEFAULT_HOLD_SEC,
  LEVELS,
  defaultPrescription,
  estimateMinutes,
  inLevel,
  programEntries,
  supersetGroups,
  toggleLevel,
  type Level,
} from '@/shared/training'
import { t } from '@/web/lib/i18n'
import { numText, parseDecimal } from '@/web/lib/num'
import { useFadeBelow } from '@/web/lib/fade'
import {
  capitalize,
  drillText,
  levelRangeLabel,
  muscleLabel,
  programToInput,
  routineTip,
  targetLabel,
  useActivateProgram,
  useSetProgramWeeks,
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
  A program is read, not a form: it opens on its own card (goal, days, notes, edited in place); the
  week on top (one chip per day of the program) opens a day as one card listing its exercises for one
  version (Corto/Medio/Lungo, picked as in Oggi), each a tappable row. Every change to a day happens in
  a sheet for that one thing (exercise, day) and is saved right away; removing anything asks first.
  "Ordina" turns the list into handles.
*/
function ProgramPage() {
  const { id } = Route.useParams()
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
  const navigate = useNavigate()
  // "Modifica con il coach": the chat, with a message about this program (or one of its days) ready to finish.
  const askCoach = (testo: string) => void navigate({ to: '/coach/chat', search: { testo, scheda: full.program.id } })
  const [editing, setEditing] = useState<Editing>(null)
  // null = the program's own card (goal, days, notes), the one a program opens on; a number = that day.
  const [selected, setSelected] = useState<number | null>(null)
  const [level, setLevel] = useState<Level>(2)
  // While "Ordina" is on: the chosen day's rows by their index, in the new order (saved with "Fatto").
  const [order, setOrder] = useState<number[] | null>(null)
  const close = () => setEditing(null)
  // Apply one change to the program and save it; then the sheet closes (or `after` runs, once the program is reloaded).
  const apply = (change: (p: ProgramInput) => ProgramInput, after: () => void = close) => save.mutateAsync(change(programToInput(full))).then(after)
  const changeDay = (day: number, f: (d: DayInput) => DayInput, after?: () => void) =>
    apply((p) => ({ ...p, days: p.days.map((d, i) => (i === day ? f(d) : d)) }), after)
  const { program, days } = full
  const index = selected == null ? 0 : Math.min(selected, days.length - 1)
  const day = days[index]!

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
    <Screen title={program.name}>
      <Link to="/allenamento/schede" className="hit -mt-1 self-start text-[11px] font-bold tracking-wider text-neutral-500 uppercase">
        {w.back}
      </Link>
      <DayStrip days={days} selected={selected == null ? null : index} onSelect={setSelected} onAdd={addDay} disabled={!!order || save.isPending} />
      {selected == null ? (
        <ProgramCard key={program.id} full={full} onDay={setSelected} onAskCoach={() => askCoach(w.askProgram(program.name))} />
      ) : order ? (
        <ReorderCard day={day} order={order} onOrder={setOrder} onDone={finishOrder} pending={save.isPending} />
      ) : (
        <DayCard
          day={day}
          level={level}
          onLevel={setLevel}
          onExercise={(i) => setEditing({ kind: 'exercise', day: index, index: i })}
          onAdd={() => setEditing({ kind: 'add', day: index })}
          onEditDay={() => setEditing({ kind: 'day', day: index })}
          onAskCoach={() => askCoach(w.askDay(program.name, day.name))}
          onRemove={
            days.length > 1
              ? () =>
                  void ask(w.deleteDay(day.name), { message: w.sessionsStay }).then(
                    (ok) => void (ok && apply((p) => ({ ...p, days: p.days.filter((_, i) => i !== index) })).then(() => setSelected(null))),
                  )
              : undefined
          }
          onReorder={() => setOrder(day.exercises.map((_, i) => i))}
        />
      )}
      {save.error && <p className="text-sm text-red-600">{save.error.message}</p>}

      {editing?.kind === 'exercise' && days[editing.day]?.exercises[editing.index] && (
        <ExerciseSheet
          key={`${editing.day}-${editing.index}`}
          ask={
            <AskCoach
              programId={program.id}
              text={w.askExercise(program.name, days[editing.day]!.name, days[editing.day]!.exercises[editing.index]!.exercise.name)}
            />
          }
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
          askWeekday={<AskCoach programId={program.id} text={w.askWeekday(program.name, days[editing.day]!.name)} label={w.askWeekdayLabel} />}
          day={days[editing.day]!}
          letter={letter(editing.day)}
          taken={days.flatMap((d, i) => (i !== editing.day && d.weekday ? [{ weekday: d.weekday, letter: letter(i), name: d.name }] : []))}
          pending={save.isPending}
          onClose={close}
          onSave={(patch) => changeDay(editing.day, (d) => ({ ...d, ...patch }))}
        />
      )}
    </Screen>
  )
}

/*
  The program's days on top, after a first chip for the program itself (its card: goal, days, notes).
  When every day has its own weekday it is the week, Monday to Sunday: a day of the program shows its
  letter, a free weekday a "+" that adds a day there. Otherwise (days with no weekday, or two on the
  same one) one chip per day, in program order, and a "+" at the end.
*/
function DayStrip({
  days,
  selected,
  onSelect,
  onAdd,
  disabled,
}: {
  days: ProgramDay[]
  selected: number | null
  onSelect: (i: number | null) => void
  onAdd: (weekday: number | null) => void
  disabled: boolean
}) {
  const weekly = days.every((d) => d.weekday) && new Set(days.map((d) => d.weekday)).size === days.length
  const chip = (key: string | number, top: string, main: ReactNode, state: 'on' | 'day' | 'free', onClick: () => void, label: string) => (
    <button
      key={key}
      type="button"
      aria-label={label}
      aria-pressed={state === 'on'}
      disabled={disabled}
      onClick={onClick}
      className={`flex min-w-11 flex-col items-center rounded-xl px-1 pt-1.5 pb-1 text-[10px] font-bold tracking-wide uppercase transition first:px-2 disabled:opacity-60 in-[.grid]:min-w-0 short:pt-1 short:pb-0.5 ${
        state === 'on' ? 'bg-accent-600 text-white' : state === 'day' ? 'bg-accent-100 text-accent-700' : 'bg-neutral-50 text-neutral-400'
      }`}
    >
      {top}
      <span
        className={`flex h-[1.4em] items-center font-display text-lg leading-tight font-extrabold short:text-base ${state === 'free' ? 'text-neutral-400' : ''}`}
      >
        {main}
      </span>
    </button>
  )
  // The program's own chip: as wide as its word, the seven weekdays share the rest.
  const program = chip('program', w.programChip, <IconList className="size-5" />, selected == null ? 'on' : 'day', () => onSelect(null), w.programCard)
  if (weekly)
    return (
      <div className="grid shrink-0 grid-cols-[auto_repeat(7,minmax(0,1fr))] gap-1">
        {program}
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
      {program}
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

/*
  The "⋯" of the program card and of a day card: two ways to change it, side by side, so "Modifica" is
  not taken for the only one (or for a text form): by hand, or by telling the coach in words; and,
  apart at the bottom, deleting it (asks first).
*/
function EditMenu({
  edit,
  editHint,
  coachHint,
  onEdit,
  onAskCoach,
  remove,
}: {
  edit: string
  editHint: string
  coachHint: string
  onEdit: () => void
  onAskCoach: () => void
  // Absent when it can't be deleted (the only day of a program).
  remove?: { label: string; onSelect: () => void }
}) {
  return (
    <ActionMenu
      label={w.editOptions}
      items={[
        { label: edit, hint: editHint, icon: <IconPencil />, onSelect: onEdit },
        { label: w.editWithCoach, hint: coachHint, icon: <IconSparkle />, onSelect: onAskCoach },
        ...(remove ? [{ ...remove, icon: <IconTrash />, danger: true }] : []),
      ]}
    />
  )
}

/*
  "Chiedi al coach" inside the exercise sheet (and "Quale giorno?" in the day sheet): opens the chat with a message
  saying what you are looking at, ready to finish ("…vorrei cambiare Military press: "), and tied to this
  program, so the change the coach offers edits it (approving the draft updates it, no copy).
*/
function AskCoach({ programId, text, label = w.askCoach }: { programId: number; text: string; label?: string }) {
  return (
    <Link
      to="/coach/chat"
      search={{ testo: text, scheda: programId }}
      className="hit flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-neutral-100 px-3 py-1.5 text-xs font-bold text-accent-700 active:bg-neutral-200"
    >
      <IconSparkle className="size-4" />
      {label}
    </Link>
  )
}

/*
  The program's own card, the one a program opens on (it used to be a separate "Dettagli" page): what
  the program is for (goal, weeks, who made it), its days (a row each, tap to open it) and the coach's
  notes, which scroll inside the card. "Modifica" turns the same card into fields; at the bottom
  "Rendi attiva" and "Elimina scheda".
*/
function ProgramCard({ full, onDay, onAskCoach }: { full: FullProgram; onDay: (i: number) => void; onAskCoach: () => void }) {
  const [editing, setEditing] = useState(false)
  return editing ? (
    <ProgramEdit full={full} onDone={() => setEditing(false)} />
  ) : (
    <ProgramRead full={full} onDay={onDay} onEdit={() => setEditing(true)} onAskCoach={onAskCoach} />
  )
}

const cardClass = 'flex min-h-0 flex-1 flex-col gap-3 rounded-3xl bg-neutral-50 p-5 short:gap-2 short:p-4'
const sectionLabel = 'text-[11px] font-bold tracking-wider text-neutral-500 uppercase'

function ProgramRead({ full, onDay, onEdit, onAskCoach }: { full: FullProgram; onDay: (i: number) => void; onEdit: () => void; onAskCoach: () => void }) {
  const { program, days } = full
  const navigate = useNavigate()
  const remove = useDeleteProgram()
  const activate = useActivateProgram()
  const setWeeks = useSetProgramWeeks(program.id)
  const [settingWeeks, setSettingWeeks] = useState(false)
  const pickWeeks = (weeks: number) => setWeeks.mutate(weeks, { onSuccess: () => setSettingWeeks(false) })
  const [body, fade] = useFadeBelow<HTMLDivElement>(`program-${program.id}-${days.length}`)
  // As the cards elsewhere in Allenamento say what they are: one accent line in capitals.
  const meta = [
    program.isActive && t.training.programs.active,
    t.training.programs.days(days.length),
    program.weeks && t.training.programs.weeks(program.weeks),
    program.source === 'ai' && t.training.programs.fromCoach,
    program.source === 'pt' && t.training.programs.fromPt,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <div className={cardClass}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-bold tracking-wider text-accent-600 uppercase">{meta}</p>
          {/* What this card is, not the program's name again (it is the page title right above). */}
          <p className="font-display text-3xl leading-none font-extrabold uppercase short:text-2xl">{w.overview}</p>
          {program.goal && (
            <p className="mt-1 line-clamp-2 text-sm text-neutral-600">
              <span className="font-semibold text-neutral-900">{w.goal}:</span> {program.goal}
            </p>
          )}
        </div>
        <EditMenu
          edit={w.editProgram}
          editHint={w.editProgramHint}
          coachHint={w.coachProgramHint}
          onEdit={onEdit}
          onAskCoach={onAskCoach}
          remove={{
            label: w.deleteProgramButton,
            onSelect: () =>
              void ask(w.deleteProgram(program.name), { message: w.sessionsDoneStay }).then((ok) => {
                if (!ok) return
                // Leave first: refetching a program that no longer exists would retry for seconds.
                void navigate({ to: '/allenamento/schede', replace: true })
                remove.mutate(program.id)
              }),
          }}
        />
      </div>
      {program.isActive && (
        <div className="shrink-0">
          <ActiveDuration
            since={program.activeSince}
            weeks={program.weeks}
            feminine
            actions={{
              onExtend: () => pickWeeks((program.weeks ?? 0) + 2),
              onSetWeeks: () => setSettingWeeks(true),
              coachText: t.duration.askProgram,
              busy: setWeeks.isPending,
            }}
          />
        </div>
      )}
      {settingWeeks && <WeeksSheet current={program.weeks} feminine onPick={pickWeeks} onClose={() => setSettingWeeks(false)} />}
      <div ref={body} className="no-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto" style={fade}>
        <ul className="divide-y divide-neutral-200">
          {days.map((d, i) => {
            // The middle version, as the list of programs counts it.
            const n = d.exercises.filter((e) => inLevel(e, 2)).length
            const kinds = new Map(d.exercises.map((e) => [e.exerciseId, e.exercise.kind]))
            return (
              <li key={d.id}>
                <button type="button" onClick={() => onDay(i)} className="flex w-full items-center gap-3 py-2.5 text-left">
                  <span className="w-11 shrink-0 rounded-full bg-accent-100 py-1 text-center text-[11px] font-bold tracking-wide text-accent-700 uppercase">
                    {d.weekday ? weekdayName(d.weekday, 'short').replace('.', '') : letter(i)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-neutral-900">{d.name}</span>
                  <span className="shrink-0 text-xs text-neutral-500 tabular-nums">
                    {[t.training.exercises(n), n > 0 && `~${estimateMinutes(d, kinds, 2)}′`].filter(Boolean).join(' · ')}
                  </span>
                  <span className="shrink-0 text-neutral-400">›</span>
                </button>
              </li>
            )
          })}
        </ul>
        {program.notes && (
          <div className="space-y-1">
            <p className={sectionLabel}>{w.notes}</p>
            {/* The coach's notes keep their line breaks. */}
            <p className="text-sm leading-relaxed whitespace-pre-line text-neutral-700">{program.notes}</p>
          </div>
        )}
      </div>
      {/* Elimina scheda is in the ⋯; here only what a program not in use needs. */}
      {!program.isActive && (
        <Button
          variant="secondary"
          className="w-full short:py-2.5"
          disabled={activate.isPending}
          onClick={() => void activate.mutateAsync(program.id).catch(() => {})}
        >
          {w.makeActive}
        </Button>
      )}
    </div>
  )
}

// Grows with its text (where the browser can), never below `rows`; no resize handle, it sizes itself.
const grow = 'field-sizing-content resize-none'

function ProgramEdit({ full, onDone }: { full: FullProgram; onDone: () => void }) {
  const { program } = full
  const save = useSaveProgram(program.id)
  const [name, setName] = useState(program.name)
  const [goal, setGoal] = useState(program.goal ?? '')
  const [weeks, setWeeks] = useState(program.weeks == null ? '' : String(program.weeks))
  const [notes, setNotes] = useState(program.notes ?? '')
  const submit = () =>
    save
      .mutateAsync({ ...programToInput(full), name: name.trim(), goal: goal.trim() || null, weeks: parseDecimal(weeks), notes: notes.trim() || null })
      .then(onDone)
      .catch(() => {})
  return (
    <div className={cardClass}>
      <div className="no-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto">
        <Field label={w.name}>
          {/* A name never has line breaks: Enter does nothing, pasted ones become spaces. */}
          <TextArea
            rows={1}
            className={grow}
            value={name}
            onChange={(e) => setName(e.target.value.replace(/\s*\n\s*/g, ' '))}
            onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          />
        </Field>
        <Field label={w.goal}>
          <TextArea rows={2} className={grow} value={goal} placeholder={w.goalPlaceholder} onChange={(e) => setGoal(e.target.value)} />
        </Field>
        <div className="w-32">
          <Field label={w.weeks}>
            <Input inputMode="numeric" value={weeks} onChange={(e) => setWeeks(e.target.value)} />
          </Field>
        </div>
        <Field label={w.notes}>
          <TextArea rows={6} className={`${grow} leading-relaxed`} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      {save.error && <p className="text-sm text-red-600">{save.error.message}</p>}
      <div className="flex gap-2">
        <Button variant="secondary" className="flex-1 short:py-2.5" onClick={onDone}>
          {t.common.cancel}
        </Button>
        <Button className="flex-1 short:py-2.5" disabled={save.isPending || !name.trim()} onClick={submit}>
          {t.common.save}
        </Button>
      </div>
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
  onAskCoach,
  onRemove,
  onReorder,
}: {
  day: ProgramDay
  level: Level
  onLevel: (level: Level) => void
  onExercise: (i: number) => void
  onAdd: () => void
  onEditDay: () => void
  onAskCoach: () => void
  // Absent for the only day of the program.
  onRemove?: () => void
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
  // Rows of this version done as a superset (alternating with the next).
  const paired = supersetGroups(entries.map((en) => en.current?.row ?? null))
  // Warm-up and cool-down of this version, as the session will have them (worked out by the app, not editable).
  const routines = routinesFor(
    day.exercises.filter((e) => inLevel(e, level)).map((e) => e.exercise),
    level,
  )
  const [routine, setRoutine] = useState<'warmup' | 'cooldown' | null>(null)
  let n = 0
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 rounded-3xl bg-neutral-50 p-5 short:gap-2 short:p-4">
      {/* On top, as one row of pills of one size: the length, a filter of the list below (its menu opens
          downwards), and Modifica for the day itself. */}
      <div className="flex items-center justify-between gap-2">
        <PillSelect<Level>
          size="sm"
          left
          icon={<IconClock />}
          label={t.training.home.version}
          value={level}
          options={LEVELS.map((l) => ({ value: l.value, label: t.labels.levels[l.value], detail: showMinutes ? `~${minutes[l.value]}′` : undefined }))}
          onChange={onLevel}
        />
        <EditMenu
          edit={w.editDay}
          editHint={w.editDayHint}
          coachHint={w.coachDayHint}
          onEdit={onEditDay}
          onAskCoach={onAskCoach}
          remove={onRemove && { label: w.deleteDayButton, onSelect: onRemove }}
        />
      </div>
      <div className="min-w-0">
        <p className="truncate text-[11px] font-bold tracking-wider text-accent-600 uppercase">{meta}</p>
        <p className="line-clamp-2 font-display text-3xl leading-none font-extrabold uppercase short:line-clamp-1 short:text-2xl">{day.name}</p>
      </div>
      <ol ref={list} className="no-scrollbar min-h-0 flex-1 divide-y divide-neutral-200 overflow-y-auto" style={fade}>
        {routines && <RoutineRow part="warmup" routine={routines.warmup} onOpen={() => setRoutine('warmup')} />}
        {entries.map((entry, i) => {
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
                  <span className="block truncate text-xs text-neutral-500">
                    {paired[i] && <span className="font-bold text-accent-700">{w.supersetTag} · </span>}
                    {entryDetail(entry)}
                  </span>
                </span>
                <span className="shrink-0 font-display text-lg font-bold text-neutral-900 tabular-nums">{targetLabel(e, { brief: true })}</span>
              </button>
            </li>
          )
        })}
        {!day.exercises.length && <li className="py-3 text-sm text-neutral-500">{w.noExercises}</li>}
        {routines && <RoutineRow part="cooldown" routine={routines.cooldown} onOpen={() => setRoutine('cooldown')} />}
      </ol>
      {/* Add and reorder: two buttons of the same height. */}
      <div className="flex items-stretch gap-2">
        <Button variant="secondary" className="min-w-0 flex-1 short:py-2.5" onClick={onAdd}>
          {w.addExerciseButton}
        </Button>
        <Button
          variant="secondary"
          aria-label={w.reorderLabel}
          title={w.reorderLabel}
          className="shrink-0 px-6 short:py-2.5"
          disabled={day.exercises.length < 2}
          onClick={onReorder}
        >
          ⇅
        </Button>
      </div>
      {routine && routines && <RoutineSheet part={routine} routine={routines[routine]} onClose={() => setRoutine(null)} />}
    </div>
  )
}

/*
  Warm-up and cool-down in a day of the program: a grey row at the top and at the bottom of the list,
  "automatico", that opens what they will be. They are not program rows: the app works them out from the
  day's exercises and the version (shared/routines.ts), so they follow the program by themselves and are
  not edited here; in the session they are the first and the last card.
*/
const ROUTINE_LABELS = { warmup: t.training.warmup, cooldown: t.training.cooldown } as const
const drillTime = (d: Routine['drills'][number]) =>
  d.sided ? t.training.routine.perSide(d.sec / 2) : d.sec >= 120 ? `${Math.round(d.sec / 60)}′` : `${d.sec}″`

function RoutineRow({ part, routine, onOpen }: { part: 'warmup' | 'cooldown'; routine: Routine; onOpen: () => void }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 py-2 text-left opacity-70">
        <span className="w-4 shrink-0" />
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-500">
          <IconClock className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-neutral-900">{ROUTINE_LABELS[part]}</span>
          <span className="block truncate text-xs text-neutral-500">
            {t.training.routine.auto} · {w.routineDrills(routine.drills.length)}
          </span>
        </span>
        <span className="shrink-0 font-display text-lg font-bold text-neutral-900 tabular-nums">~{Math.max(1, Math.round(routine.sec / 60))}′</span>
      </button>
    </li>
  )
}

function RoutineSheet({ part, routine, onClose }: { part: 'warmup' | 'cooldown'; routine: Routine; onClose: () => void }) {
  return (
    <Sheet title={ROUTINE_LABELS[part]} onClose={onClose}>
      <p className="-mt-1 text-xs text-neutral-500">{w.routineHint}</p>
      <ol className="divide-y divide-neutral-200">
        {routine.drills.map((d, i) => (
          <li key={d.id} className="flex gap-3 py-2">
            <span className="w-4 shrink-0 pt-3 text-center text-xs font-bold text-neutral-400 tabular-nums">{i + 1}</span>
            <ExerciseThumb media={drillMedia(d.id)} className="size-10" fallback={<IconDumbbell className="size-5 text-neutral-400" />} />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-semibold text-neutral-900">{drillText(d).name}</span>
                <span className="shrink-0 text-xs font-semibold text-neutral-500">{drillTime(d)}</span>
              </span>
              <span className="block text-xs text-neutral-500">{drillText(d).how}</span>
            </span>
          </li>
        ))}
      </ol>
      {routine.tip && <p className="rounded-2xl bg-neutral-100 px-3 py-2 text-xs text-neutral-600">{routineTip(routine.tip)}</p>}
    </Sheet>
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
    <span className="mb-1 flex items-center justify-between gap-2">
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
const ws = t.training.program.sentence
// The words of the exercise sheet's sentences that are values (see `sentence` in the dictionaries).
type Token = 'sets' | 'reps' | 'load' | 'rest' | 'duration' | 'distance' | 'zone' | 'pace' | 'type' | 'versions' | 'notes' | 'warmup' | 'superset'
const str = (v: number | null | undefined) => numText(v)

function ExerciseSheet({
  ask: askCoach,
  entry,
  pending,
  onClose,
  onSave,
  onRemove,
}: {
  // "Chiedi al coach" for this exercise (opens the chat about it).
  ask: ReactNode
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
  // A pyramid: the reps of each set ("12-10-8"); null = the same range in every set.
  const [steps, setSteps] = useState<string[] | null>(entry.repsBySet && entry.repsBySet.length >= 2 ? entry.repsBySet.map(String) : null)
  const [warmup, setWarmup] = useState(str(entry.warmupSets))
  const [superset, setSuperset] = useState(!!entry.supersetWithNext)
  const [notes, setNotes] = useState(entry.notes ?? '')
  const [levels, setLevels] = useState({ minLevel: entry.minLevel, maxLevel: entry.maxLevel })
  const [customRest, setCustomRest] = useState(entry.restSec != null && !RESTS.includes(entry.restSec))
  const set = (k: keyof typeof v) => (value: string) => setV((x) => ({ ...x, [k]: value }))
  const n = (k: keyof typeof v) => parseDecimal(String(v[k] ?? ''))
  const cardio = exercise.kind === 'cardio'
  const timed = !!exercise.timed
  // Which sentence: what the prescription of this kind of exercise is made of.
  const template = cardio ? ws.cardio : timed ? ws.timed : exercise.kind === 'pesi' ? ws.strength : ws.bodyweight
  const [focus, setFocus] = useState<Token>(cardio ? 'duration' : 'sets')
  const range = (lo: string, hi: string) => (lo && hi && lo !== hi ? `${lo}–${hi}` : hi || lo || '–')
  const kg = n('targetLoadKg')
  const rest = n('restSec')
  const warmups = parseDecimal(warmup)
  const values: Record<Token, string> = {
    sets: steps ? String(steps.length) : v.sets || '–',
    reps: steps ? steps.map((x) => x || '–').join('-') : range(v.repsMin || (timed ? String(DEFAULT_HOLD_SEC) : ''), v.repsMax),
    warmup: warmups ? ws.warmupSets(warmups) : ws.noWarmup,
    superset: superset ? ws.supersetYes : ws.supersetNo,
    load: kg ? `${v.targetLoadKg} kg` : ws.noLoad,
    rest: rest != null ? restText(rest) : '–',
    duration: v.durationMin ? ws.minutes(v.durationMin) : ws.anyDuration,
    distance: v.distanceKm ? `${v.distanceKm} km` : ws.anyDistance,
    zone: v.hrZone ? ws.zone(v.hrZone) : ws.anyZone,
    pace: v.targetPace.trim() ? `${v.targetPace.trim()}/km` : ws.anyPace,
    type: v.cardioType.trim() || ws.noType,
    versions: ws.versionsPhrase[`${levels.minLevel}-${levels.maxLevel}` as keyof typeof ws.versionsPhrase] ?? '–',
    notes: notes.trim() ? (notes.trim().length > 32 ? `${notes.trim().slice(0, 30)}…` : notes.trim()) : ws.noNotes,
  }
  // The control of the word being edited.
  const editor = (): ReactNode => {
    switch (focus) {
      case 'sets':
        return (
          <Stepper
            label={w.sets}
            value={steps ? String(steps.length) : v.sets}
            onChange={(value) => {
              set('sets')(value)
              // A pyramid grows with the last number again, or loses its last sets.
              const count = parseDecimal(value)
              if (steps && count && count >= 1) setSteps(Array.from({ length: Math.min(count, 20) }, (_, i) => steps[i] ?? steps.at(-1) ?? ''))
            }}
            step={1}
            max={20}
            small
          />
        )
      case 'superset':
        return (
          <div className="grid grid-cols-2 gap-1.5">
            <Choice wide on={!superset} onClick={() => setSuperset(false)}>
              {ws.supersetNo}
            </Choice>
            <Choice wide on={superset} onClick={() => setSuperset(true)}>
              {ws.supersetYes}
            </Choice>
          </div>
        )
      case 'warmup':
        return <Stepper label={w.warmupSets} value={warmup} onChange={setWarmup} step={1} max={5} small />
      case 'reps':
        return (
          <div className="space-y-2">
            {!timed && (
              <div className="grid grid-cols-2 gap-1.5">
                <Choice wide on={!steps} onClick={() => flatten()}>
                  {w.repsSame}
                </Choice>
                <Choice wide on={!!steps} onClick={() => !steps && setSteps(pyramidFrom())}>
                  {w.repsBySet}
                </Choice>
              </div>
            )}
            {steps ? (
              <div className="grid grid-cols-3 gap-1.5">
                {steps.map((x, i) => (
                  <Stepper
                    key={i}
                    label={w.setN(i + 1)}
                    value={x}
                    onChange={(value) => setSteps(steps.map((y, j) => (j === i ? value : y)))}
                    step={1}
                    max={600}
                    small
                  />
                ))}
              </div>
            ) : (
              <RangeStepper
                label={timed ? w.seconds : w.reps}
                min={v.repsMin || (timed ? String(DEFAULT_HOLD_SEC) : '')}
                max={v.repsMax}
                onChange={(lo, hi) => setV((x) => ({ ...x, repsMin: lo, repsMax: hi }))}
                step={timed ? 5 : 1}
                limit={600}
              />
            )}
          </div>
        )
      case 'load':
        return <Stepper label={w.load} value={v.targetLoadKg} onChange={set('targetLoadKg')} step={2.5} small />
      case 'rest':
        return (
          <div className="space-y-2">
            <div className="grid auto-cols-fr grid-flow-col gap-1.5">
              {RESTS.map((sec) => (
                <Choice
                  key={sec}
                  wide
                  on={!customRest && rest === sec}
                  onClick={() => {
                    setCustomRest(false)
                    set('restSec')(String(sec))
                  }}
                >
                  {restText(sec)}
                </Choice>
              ))}
              <Choice wide on={customRest} onClick={() => setCustomRest(true)}>
                {w.restOther}
              </Choice>
            </div>
            {customRest && <Stepper label={w.restSeconds} value={v.restSec} onChange={set('restSec')} step={15} max={900} small />}
          </div>
        )
      case 'duration':
        return <Stepper label={w.minutes} value={v.durationMin} onChange={set('durationMin')} step={5} small />
      case 'distance':
        return <Stepper label={w.km} value={v.distanceKm} onChange={set('distanceKm')} step={0.5} small />
      case 'zone':
        return (
          <div className="grid auto-cols-fr grid-flow-col gap-1.5">
            <Choice wide on={v.hrZone == null} onClick={() => setV((x) => ({ ...x, hrZone: null }))}>
              –
            </Choice>
            {[1, 2, 3, 4, 5].map((z) => (
              <Choice key={z} wide on={v.hrZone === z} onClick={() => setV((x) => ({ ...x, hrZone: z }))}>
                Z{z}
              </Choice>
            ))}
          </div>
        )
      case 'pace':
        return (
          <label className="block">
            <Caption>{w.pace}</Caption>
            <Input value={v.targetPace} placeholder="6:00" inputMode="text" onChange={(e) => set('targetPace')(e.target.value)} />
          </label>
        )
      case 'type':
        return (
          <label className="block">
            <Caption>{w.type}</Caption>
            <Input value={v.cardioType} placeholder={w.typePlaceholder} onChange={(e) => set('cardioType')(e.target.value)} />
          </label>
        )
      case 'versions':
        return (
          <div className="grid grid-cols-3 gap-1.5">
            {LEVELS.map((l) => {
              const on = inLevel(levels, l.value)
              return (
                <button
                  key={l.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setLevels(toggleLevel(levels, l.value))}
                  className={`rounded-xl py-2 text-xs font-bold ${on ? 'bg-accent-100 text-accent-700 ring-2 ring-accent-600 ring-inset' : 'bg-neutral-50 text-neutral-500'}`}
                >
                  {t.labels.levels[l.value]}
                </button>
              )
            })}
          </div>
        )
      case 'notes':
        return <TextArea value={notes} placeholder={w.techPlaceholder} onChange={(e) => setNotes(e.target.value)} />
    }
  }

  // From the same reps in every set to one number per set: a descending start from the range (12, 10, 8).
  const pyramidFrom = () => {
    const count = Math.min(Math.max(n('sets') ?? 3, 2), 20)
    const top = n('repsMax') ?? n('repsMin') ?? 10
    const low = Math.min(n('repsMin') ?? top, top)
    return Array.from({ length: count }, (_, i) => String(Math.round(top - ((top - low || 2 * (count - 1)) * i) / (count - 1))))
  }
  // Back to one range: the pyramid's lowest and highest.
  const flatten = () => {
    if (!steps) return
    const nums = steps.map((x) => parseDecimal(x)).filter((x): x is number => !!x)
    if (nums.length) setV((x) => ({ ...x, sets: String(steps.length), repsMin: String(Math.min(...nums)), repsMax: String(Math.max(...nums)) }))
    setSteps(null)
  }
  const pyramidValues = steps?.map((x) => parseDecimal(x)).filter((x): x is number => !!x) ?? []

  const swap = (ex: Exercise) => {
    // Another kind of work (a run for a lift, a hold for reps) starts from what suits it; otherwise the numbers stay.
    const same = (ex.kind === 'cardio') === cardio && !!ex.timed === timed
    if (!same) {
      setV(fields(defaultPrescription(ex)))
      setSteps(null)
      setWarmup('')
      setCustomRest(false)
      setFocus(ex.kind === 'cardio' ? 'duration' : 'sets')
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
            repsBySet: null,
            warmupSets: null,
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
            // A pyramid sets sets and range itself (the server keeps them in step).
            repsBySet: !timed && steps && pyramidValues.length >= 2 ? pyramidValues : null,
            warmupSets: timed ? null : parseDecimal(warmup) || null,
            targetLoadKg: timed ? null : n('targetLoadKg'),
            restSec: n('restSec'),
            durationMin: null,
            distanceKm: null,
            targetPace: null,
            hrZone: null,
            cardioType: null,
          }),
      notes: notes.trim() || null,
      supersetWithNext: !cardio && superset,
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
          <div className="-mt-1 flex items-center gap-3">
            <ExerciseThumb media={exercise.media} className="size-11" fallback={<IconDumbbell className="size-5 text-neutral-400" />} />
            <p className="min-w-0 flex-1 truncate text-xs text-neutral-500">
              {[t.labels.kinds[exercise.kind], exercise.muscles.map((m) => muscleLabel(m)).join(', ')].filter(Boolean).join(' · ')}
            </p>
            {askCoach}
          </div>
          {/* The prescription as a coach would say it; each highlighted word is a value, tapped it gets its control below. */}
          <Sentence template={template} values={values} focus={focus} onFocus={setFocus} />
          {!cardio && !timed && <Sentence template={ws.warmup} values={values} focus={focus} onFocus={setFocus} small />}
          {!cardio && <Sentence template={ws.superset} values={values} focus={focus} onFocus={setFocus} small />}
          <Sentence template={ws.versions} values={values} focus={focus} onFocus={setFocus} small />
          <Sentence template={ws.notes} values={values} focus={focus} onFocus={setFocus} small />
          <div>{editor()}</div>
          <div className="flex gap-2">
            <Button variant="secondary" className="shrink-0 px-4 text-accent-700" onClick={() => setSwapping(true)}>
              {w.swap}
            </Button>
            <Button className="flex-1" disabled={pending} onClick={submit}>
              {t.common.save}
            </Button>
          </div>
          <button type="button" className="w-full py-1 text-center text-sm text-red-600" disabled={pending} onClick={onRemove}>
            {w.removeFromProgram}
          </button>
        </>
      )}
    </Sheet>
  )
}

/*
  One sentence of the exercise sheet: the template's {keys} become tappable words (the value, or what
  an empty one means: "senza peso", "zona libera"); the one being edited is filled with the accent.
*/
function Sentence({
  template,
  values,
  focus,
  onFocus,
  small,
}: {
  template: string
  values: Partial<Record<Token, string>>
  focus: Token
  onFocus: (k: Token) => void
  small?: boolean
}) {
  const parts = template.split(/\{(\w+)\}/)
  // Punctuation right after a word stays on its line with it ("libero." never breaks before the dot).
  const glued = (i: number) => parts[i + 1]?.match(/^[.,:;!?]+/)?.[0] ?? ''
  return (
    <p className={`font-display leading-[1.4] font-bold text-neutral-600 uppercase ${small ? 'text-xl' : 'text-[28px] short:text-2xl'}`}>
      {parts.map((part, i) => {
        if (i % 2 === 0) return i > 0 ? part.slice(glued(i - 1).length) : part
        const key = part as Token
        const on = key === focus
        return (
          <span key={i} className="whitespace-nowrap">
            <button
              type="button"
              aria-pressed={on}
              onClick={() => onFocus(key)}
              className={`inline rounded-lg border-b-2 px-1.5 leading-tight font-extrabold uppercase transition ${
                on ? 'border-accent-700 bg-accent-600 text-white' : 'border-accent-600 bg-accent-100 text-accent-700'
              }`}
            >
              {values[key]}
            </button>
            {glued(i)}
          </span>
        )
      })}
    </p>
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
  askWeekday,
  day,
  letter: own,
  taken,
  pending,
  onClose,
  onSave,
}: {
  // "Chiedi al coach" for which weekday to put this day on.
  askWeekday: ReactNode
  day: ProgramDay
  letter: string
  // Weekdays the other days of the program already have: still allowed, but said plainly.
  taken: { weekday: number; letter: string; name: string }[]
  pending: boolean
  onClose: () => void
  onSave: (patch: { name: string; weekday: number | null }) => Promise<unknown>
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
        <Caption aside={askWeekday}>{w.suggestedDay}</Caption>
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
    </Sheet>
  )
}
