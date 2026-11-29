import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { ask } from '@/web/components/Confirm'
import { Button, Field, Input, Loading, TextArea } from '@/web/components/ui'
import { t } from '@/web/lib/i18n'
import { parseDecimal } from '@/web/lib/num'
import { programToInput, useActivateProgram, useDeleteProgram, useProgram, useSaveProgram, type FullProgram } from '@/web/lib/training'

const w = t.training.program

export const Route = createFileRoute('/allenamento/schede/$id_/modifica')({ component: EditProgramPage })

/*
  A program's name, goal, weeks and notes, on a page of their own: the coach writes long names and
  notes, which a bottom sheet showed two lines at a time. Fields take the full width and grow with
  their text; "Salva" stays at the top, the rarer actions (make active, delete) at the bottom.
*/
function EditProgramPage() {
  const { id } = Route.useParams()
  const { data, isLoading } = useProgram(Number(id))
  if (isLoading) return <Loading />
  if (!data) return <p className="text-sm text-red-600">{w.notFound}</p>
  return <EditProgram full={data} />
}

// Grows with its text (where the browser can), never below `rows`.
const grow = 'field-sizing-content'

function EditProgram({ full }: { full: FullProgram }) {
  const { program } = full
  const navigate = useNavigate()
  const save = useSaveProgram(program.id)
  const remove = useDeleteProgram()
  const activate = useActivateProgram()
  const [name, setName] = useState(program.name)
  const [goal, setGoal] = useState(program.goal ?? '')
  const [weeks, setWeeks] = useState(program.weeks == null ? '' : String(program.weeks))
  const [notes, setNotes] = useState(program.notes ?? '')
  const back = () => navigate({ to: '/allenamento/schede/$id', params: { id: String(program.id) } })

  const submit = () =>
    save
      .mutateAsync({ ...programToInput(full), name: name.trim(), goal: goal.trim() || null, weeks: parseDecimal(weeks), notes: notes.trim() || null })
      .then(back)
      .catch(() => {})

  return (
    <section className="space-y-4">
      <header className="space-y-1">
        <Link to="/allenamento/schede/$id" params={{ id: String(program.id) }} className="hit text-[11px] font-bold tracking-wider text-neutral-500 uppercase">
          {w.backToProgram}
        </Link>
        <div className="flex items-center justify-between gap-3">
          <h1>{w.editTitle}</h1>
          <button
            type="button"
            disabled={save.isPending || !name.trim()}
            onClick={submit}
            className="hit shrink-0 rounded-full bg-accent-600 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase disabled:opacity-40"
          >
            {t.common.save}
          </button>
        </div>
      </header>
      {save.error && <p className="text-sm text-red-600">{save.error.message}</p>}

      <Card>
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
      </Card>

      <Card>
        <Field label={w.notes}>
          <TextArea rows={8} className={`${grow} min-h-48 leading-relaxed`} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </Card>

      <div className="space-y-2 pb-2">
        {!program.isActive && (
          <Button
            variant="secondary"
            className="w-full"
            disabled={activate.isPending}
            onClick={() =>
              activate
                .mutateAsync(program.id)
                .then(back)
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
    </section>
  )
}

function Card({ children }: { children: ReactNode }) {
  return <div className="space-y-4 rounded-3xl bg-neutral-50 p-5">{children}</div>
}
