import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { ask } from '@/web/components/Confirm'
import { Button, Field, Input, Loading, TextArea } from '@/web/components/ui'
import { t } from '@/web/lib/i18n'
import { parseDecimal } from '@/web/lib/num'
import { programToInput, useActivateProgram, useDeleteProgram, useProgram, useSaveProgram, type FullProgram } from '@/web/lib/training'

const w = t.training.program

export const Route = createFileRoute('/allenamento/schede/$id_/dettagli')({ component: ProgramDetailsPage })

/*
  A program's name, goal, weeks and notes, on a page of their own: the coach writes long names and
  notes, which a bottom sheet showed two lines at a time. The page reads them; "Modifica" turns the
  same card into fields (full width, growing with their text) until "Salva" or "Annulla".
*/
function ProgramDetailsPage() {
  const { id } = Route.useParams()
  const { data, isLoading } = useProgram(Number(id))
  if (isLoading) return <Loading />
  if (!data) return <p className="text-sm text-red-600">{w.notFound}</p>
  return <ProgramDetails full={data} />
}

const label = 'block text-xs font-semibold tracking-wider text-neutral-500 uppercase'
// Grows with its text (where the browser can), never below `rows`; no resize handle, it sizes itself.
const grow = 'field-sizing-content resize-none'

function ProgramDetails({ full }: { full: FullProgram }) {
  const { program } = full
  const [editing, setEditing] = useState(false)
  return (
    <section className="space-y-4">
      <Link
        to="/allenamento/schede/$id"
        params={{ id: String(program.id) }}
        className="hit block text-[11px] font-bold tracking-wider text-neutral-500 uppercase"
      >
        {w.backToProgram}
      </Link>
      {editing ? <EditCard full={full} onDone={() => setEditing(false)} /> : <ViewCard full={full} onEdit={() => setEditing(true)} />}
    </section>
  )
}

function ViewCard({ full, onEdit }: { full: FullProgram; onEdit: () => void }) {
  const { program } = full
  const navigate = useNavigate()
  const remove = useDeleteProgram()
  const activate = useActivateProgram()
  const text = (value: string | number | null) => (value == null || value === '' ? <span className="text-neutral-400">—</span> : value)
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1>{w.detailsTitle}</h1>
        <button type="button" onClick={onEdit} className="hit shrink-0 rounded-full bg-neutral-100 px-4 py-2 text-xs font-bold tracking-wide uppercase">
          {t.common.edit}
        </button>
      </div>
      <dl className="space-y-4 rounded-3xl bg-neutral-50 p-5">
        <div className="space-y-1">
          <dt className={label}>{w.name}</dt>
          <dd className="font-display text-2xl leading-tight font-extrabold text-neutral-900 uppercase">{program.name}</dd>
        </div>
        <div className="space-y-1">
          <dt className={label}>{w.goal}</dt>
          <dd className="text-base text-neutral-900">{text(program.goal)}</dd>
        </div>
        <div className="space-y-1">
          <dt className={label}>{w.weeks}</dt>
          <dd className="text-base text-neutral-900 tabular-nums">{text(program.weeks)}</dd>
        </div>
        <div className="space-y-1">
          <dt className={label}>{w.notes}</dt>
          {/* The coach's notes keep their line breaks. */}
          <dd className="text-base leading-relaxed whitespace-pre-line text-neutral-900">{text(program.notes)}</dd>
        </div>
      </dl>
      <div className="space-y-2 pb-2">
        {!program.isActive && (
          <Button
            variant="secondary"
            className="w-full"
            disabled={activate.isPending}
            onClick={() =>
              activate
                .mutateAsync(program.id)
                .then(() => navigate({ to: '/allenamento/schede/$id', params: { id: String(program.id) } }))
                .catch(() => {})
            }
          >
            {w.makeActive}
          </Button>
        )}
        <button
          type="button"
          className="w-full py-2 text-center text-sm text-red-600"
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
      </div>
    </>
  )
}

function EditCard({ full, onDone }: { full: FullProgram; onDone: () => void }) {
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
    <>
      <div className="flex items-center justify-between gap-3">
        <h1>{w.editTitle}</h1>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" onClick={onDone} className="hit px-3 py-2 text-xs font-bold tracking-wide text-neutral-600 uppercase">
            {t.common.cancel}
          </button>
          <button
            type="button"
            disabled={save.isPending || !name.trim()}
            onClick={submit}
            className="hit rounded-full bg-accent-600 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase disabled:opacity-40"
          >
            {t.common.save}
          </button>
        </div>
      </div>
      {save.error && <p className="text-sm text-red-600">{save.error.message}</p>}
      <div className="space-y-4 rounded-3xl bg-neutral-50 p-5">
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
          <TextArea rows={8} className={`${grow} min-h-48 leading-relaxed`} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
    </>
  )
}
