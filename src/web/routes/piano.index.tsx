import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { PlanForm } from '@/web/components/PlanForm'
import { Button, Loading, Macros } from '@/web/components/ui'
import { SLOT_LABELS, dailyRange } from '@/shared/nutrition'
import { useProfile } from '@/web/lib/profile'
import { useActivatePlan, useActivePlan, useCreateOption, useDeletePlan, usePlans, useSavePlan, type FullPlan } from '@/web/lib/plans'
import { ask } from '@/web/components/Confirm'

export const Route = createFileRoute('/piano/')({ component: PlanPage })

function PlanPage() {
  const active = useActivePlan()
  const [creating, setCreating] = useState(false)
  const create = useSavePlan()

  if (active.isLoading) return <Loading />

  if (!active.data || creating) {
    return (
      <section className="space-y-4">
        <h1>Nuovo piano</h1>
        <PlanForm
          submitting={create.isPending}
          error={create.error?.message}
          onCancel={active.data ? () => setCreating(false) : undefined}
          onSubmit={(input) => create.mutate(input, { onSuccess: () => setCreating(false) })}
        />
      </section>
    )
  }

  return <ActivePlan full={active.data} onNew={() => setCreating(true)} />
}

function ActivePlan({ full, onNew }: { full: FullPlan; onNew: () => void }) {
  const { plan, slots } = full
  const [editing, setEditing] = useState(false)
  const save = useSavePlan(plan.id)
  const remove = useDeletePlan()
  const targets = useProfile().data?.targets
  const range = dailyRange(slots.map((s) => ({ slot: s.slot, options: s.options.map((o) => ({ id: o.id, kcal: o.totals.kcal })) })))
  const inRange = !targets || (range.min <= targets.kcalTarget && targets.kcalTarget <= range.max)

  return (
    <section className="space-y-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate">{plan.name}</h1>
          {targets ? (
            <p className="text-sm text-neutral-500">
              Target {targets.kcalTarget} kcal · P {targets.protein} · C {targets.carbs} · G {targets.fat}{' '}
              <Link to="/profilo" className="text-accent-700">
                dal profilo
              </Link>
            </p>
          ) : (
            <Link to="/benvenuto" className="text-sm text-accent-700">
              Completa il profilo per avere il target
            </Link>
          )}
        </div>
        {!editing && (
          <button type="button" className="shrink-0 text-sm text-accent-700" onClick={() => setEditing(true)}>
            Modifica
          </button>
        )}
      </header>

      {editing && (
        <div className="space-y-3 rounded-2xl bg-neutral-50 p-4">
          <PlanForm
            initial={plan}
            submitting={save.isPending}
            error={save.error?.message}
            onCancel={() => setEditing(false)}
            onSubmit={(input) => save.mutate(input, { onSuccess: () => setEditing(false) })}
          />
          <Button
            variant="danger"
            className="w-full"
            disabled={remove.isPending}
            onClick={() =>
              ask(`Eliminare il piano "${plan.name}"?`, { message: 'Con tutte le sue opzioni.' }).then((ok) => void (ok && remove.mutate(plan.id)))
            }
          >
            Elimina piano
          </Button>
        </div>
      )}

      <div className="flex items-center justify-between rounded-2xl bg-neutral-50 p-4 text-sm">
        <span>
          Range giornaliero{' '}
          <b className={inRange ? 'text-accent-700' : 'text-amber-600'}>
            {Math.round(range.min)}–{Math.round(range.max)} kcal
          </b>
        </span>
        <span className="flex gap-4">
          <Link to="/piano/settimana" className="font-medium text-accent-700">
            Settimana →
          </Link>
          {/* The shopping list comes from this plan: it lives here, not in the bottom bar. */}
          <Link to="/spesa" className="font-medium text-accent-700">
            Spesa →
          </Link>
        </span>
      </div>

      {slots.map((s) => (
        <SlotOptions key={s.slot} planId={plan.id} slot={s.slot} options={s.options} />
      ))}

      <OtherPlans activeId={plan.id} onNew={onNew} />
    </section>
  )
}

function SlotOptions({ planId, slot, options }: { planId: number; slot: FullPlan['slots'][number]['slot']; options: FullPlan['slots'][number]['options'] }) {
  const navigate = useNavigate()
  const create = useCreateOption(planId)
  // Next free letter: "Pranzo A", "Pranzo B", …
  const name = `${SLOT_LABELS[slot]} ${String.fromCharCode(65 + options.length)}`

  return (
    <div>
      <div className="flex items-center justify-between">
        <h2 className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">{SLOT_LABELS[slot]}</h2>
        <button
          type="button"
          className="text-sm text-accent-700"
          disabled={create.isPending}
          onClick={() =>
            create.mutate(
              { mealSlot: slot, name },
              { onSuccess: (o) => navigate({ to: '/piano/$planId/opzioni/$optionId', params: { planId: String(planId), optionId: String(o.id) } }) },
            )
          }
        >
          + Opzione
        </button>
      </div>
      {options.length === 0 ? (
        <p className="py-2 text-sm text-neutral-400">Nessuna opzione.</p>
      ) : (
        <ul className="divide-y divide-neutral-200">
          {options.map((o) => (
            <li key={o.id}>
              <Link to="/piano/$planId/opzioni/$optionId" params={{ planId: String(planId), optionId: String(o.id) }} className="block py-2.5">
                <p className="font-medium">{o.name}</p>
                <Macros {...o.totals} />
                <span className="text-xs text-neutral-400"> · {o.items.map((i) => i.name).join(', ') || 'vuota'}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function OtherPlans({ activeId, onNew }: { activeId: number; onNew: () => void }) {
  const { data } = usePlans()
  const activate = useActivatePlan()
  const others = (data ?? []).filter((p) => p.id !== activeId)

  return (
    <div className="space-y-2 border-t border-neutral-100 pt-4">
      {others.length > 0 && (
        <ul className="divide-y divide-neutral-200 text-sm">
          {others.map((p) => (
            <li key={p.id} className="flex items-center justify-between py-2">
              <span>{p.name}</span>
              <button type="button" className="text-accent-700" disabled={activate.isPending} onClick={() => activate.mutate(p.id)}>
                Attiva
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button variant="secondary" className="w-full" onClick={onNew}>
        + Nuovo piano
      </Button>
    </div>
  )
}
