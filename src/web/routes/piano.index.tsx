import { OptionItems } from '@/web/components/OptionItems'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { PlanForm } from '@/web/components/PlanForm'
import { Button, MACRO_BG, Macros } from '@/web/components/ui'
import { MEAL_SLOTS, dailyRange, type MealSlot } from '@/shared/nutrition'
import { CenterHeader, OneScreen, OneScreenSkeleton, Row, Rows } from '@/web/components/OneScreen'
import { Sheet } from '@/web/components/Sheet'
import { useProfile } from '@/web/lib/profile'
import {
  activePlanQuery,
  useActivatePlan,
  useActivePlan,
  useCreateOption,
  useDeletePlan,
  usePlans,
  useSavePlan,
  WEEKDAYS_SHORT,
  type FullPlan,
} from '@/web/lib/plans'
import { ask } from '@/web/components/Confirm'
import { prefetch } from '@/web/lib/query'
import { t } from '@/web/lib/i18n'

export const Route = createFileRoute('/piano/')({ loader: () => prefetch(activePlanQuery()), component: PlanPage })

function PlanPage() {
  const active = useActivePlan()
  const [creating, setCreating] = useState(false)
  const create = useSavePlan()

  if (active.isLoading)
    return (
      <OneScreen>
        <CenterHeader title={t.nutrition.plan.title} />
        <OneScreenSkeleton rows={MEAL_SLOTS.length} />
      </OneScreen>
    )

  if (!active.data || creating) {
    return (
      <section className="space-y-4">
        <h1>{t.nutrition.plan.newTitle}</h1>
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

// Laid out like Oggi: summary card (daily range vs target, Settimana and Spesa), a row per meal; a meal's
// options open in a sheet, and the plan itself (rename, delete, switch, new) in the "⋯" sheet.
function ActivePlan({ full, onNew }: { full: FullPlan; onNew: () => void }) {
  const { plan, slots } = full
  const [manage, setManage] = useState(false)
  const [openSlot, setOpenSlot] = useState<MealSlot | null>(null)
  const targets = useProfile().data?.targets
  const range = dailyRange(slots.map((s) => ({ slot: s.slot, options: s.options.map((o) => ({ id: o.id, kcal: o.totals.kcal })) })))
  const inRange = !targets || (range.min <= targets.kcalTarget && targets.kcalTarget <= range.max)

  return (
    <OneScreen>
      <CenterHeader
        title={t.nutrition.plan.title}
        subtitle={plan.name}
        right={
          <button
            type="button"
            aria-label={t.nutrition.plan.manage}
            className="grid size-11 place-items-center rounded-full bg-neutral-100 text-xl leading-none font-bold text-neutral-700"
            onClick={() => setManage(true)}
          >
            ⋯
          </button>
        }
      />

      <div className="shrink-0 space-y-3 rounded-3xl bg-neutral-50 p-4">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">{t.nutrition.plan.perDay}</p>
          <p className="text-sm text-neutral-500">
            <b className={`font-display text-3xl leading-none font-extrabold ${inRange ? 'text-neutral-900' : 'text-amber-500'}`}>
              {Math.round(range.min)}–{Math.round(range.max)}
            </b>{' '}
            kcal
          </p>
          {targets ? (
            <p className="text-xs text-neutral-500">
              {t.nutrition.target} <b className="font-semibold text-neutral-800">{targets.kcalTarget} kcal</b>{' '}
              {inRange ? (
                <span className="text-accent-700">{t.nutrition.plan.inRange}</span>
              ) : (
                <span className="text-amber-600">{t.nutrition.plan.outOfRange}</span>
              )}
            </p>
          ) : (
            <Link to="/benvenuto" className="text-xs text-accent-700">
              {t.nutrition.plan.noTarget}
            </Link>
          )}
        </div>
        {targets && (
          <div className="grid grid-cols-3 gap-3 text-xs">
            {(
              [
                [t.nutrition.macros.protein, targets.protein, MACRO_BG.protein],
                [t.nutrition.macros.carbs, targets.carbs, MACRO_BG.carbs],
                [t.nutrition.macros.fat, targets.fat, MACRO_BG.fat],
              ] as const
            ).map(([label, g, color]) => (
              <p key={label} className="min-w-0">
                <span className="flex items-center gap-1.5 truncate text-[11px] font-semibold text-neutral-500">
                  <span className={`size-1.5 shrink-0 rounded-full ${color}`} />
                  {label}
                </span>
                <b className="font-semibold text-neutral-900">{Math.round(g)}</b> <span className="text-neutral-400">g</span>
              </p>
            ))}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <Link to="/piano/settimana" className="rounded-full bg-neutral-100 py-2 text-center font-semibold text-neutral-800">
            {t.nutrition.plan.week}
          </Link>
          {/* The shopping list comes from this plan: it lives here, not in the bottom bar. */}
          <Link to="/spesa" className="rounded-full bg-neutral-100 py-2 text-center font-semibold text-neutral-800">
            {t.nutrition.plan.shoppingList}
          </Link>
        </div>
      </div>

      {/* Not today's menu: every option of a meal can be eaten on any day (the week only suggests one). */}
      <p className="-mb-1 shrink-0 px-1 text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">{t.nutrition.plan.optionsHeading}</p>
      <Rows count={slots.length}>
        {slots.map((s) => {
          const kcal = s.options.map((o) => o.totals.kcal)
          return (
            <Row
              key={s.slot}
              title={t.labels.slots[s.slot]}
              dim={s.options.length === 0}
              detail={
                s.options.length ? `${t.nutrition.plan.optionCount(s.options.length)} · ${s.options.map((o) => o.name).join(', ')}` : t.nutrition.plan.noOptions
              }
              value={
                kcal.length > 0 && (
                  <span className="shrink-0 text-xs text-neutral-500">
                    {Math.round(Math.min(...kcal)) === Math.round(Math.max(...kcal))
                      ? Math.round(kcal[0]!)
                      : `${Math.round(Math.min(...kcal))}–${Math.round(Math.max(...kcal))}`}{' '}
                    kcal
                  </span>
                )
              }
              onClick={() => setOpenSlot(s.slot)}
            >
              {openSlot === s.slot && (
                <Sheet title={t.labels.slots[s.slot]} onClose={() => setOpenSlot(null)}>
                  <SlotOptions planId={plan.id} slot={s.slot} options={s.options} schedule={full.schedule} />
                </Sheet>
              )}
            </Row>
          )
        })}
      </Rows>

      {manage && (
        <Sheet title={t.nutrition.plan.manage} onClose={() => setManage(false)}>
          <ManagePlan
            full={full}
            onClose={() => setManage(false)}
            onNew={() => {
              setManage(false)
              onNew()
            }}
          />
        </Sheet>
      )}
    </OneScreen>
  )
}

// A meal's options, each opening its editor, plus "+ Nuova opzione".
function SlotOptions({
  planId,
  slot,
  options,
  schedule,
}: {
  planId: number
  slot: MealSlot
  options: FullPlan['slots'][number]['options']
  schedule: FullPlan['schedule']
}) {
  // The days the week suggests each option on (weekday 1 = Monday).
  const daysOf = (id: number) =>
    schedule
      .filter((c) => c.mealSlot === slot && c.mealOptionId === id)
      .map((c) => c.weekday)
      .sort((a, b) => a - b)
      .map((d) => WEEKDAYS_SHORT[d - 1]!)
  const navigate = useNavigate()
  const create = useCreateOption(planId)
  // Next free letter: "Pranzo A", "Pranzo B", …
  const name = `${t.labels.slots[slot]} ${String.fromCharCode(65 + options.length)}`
  const open = (optionId: number) => navigate({ to: '/piano/$planId/opzioni/$optionId', params: { planId: String(planId), optionId: String(optionId) } })

  return (
    <div className="space-y-2">
      <p className="text-xs text-neutral-500">{options.length === 0 ? t.nutrition.plan.noOptionsForSlot : t.nutrition.plan.optionsIntro(slot)}</p>
      {options.map((o) => (
        <button key={o.id} type="button" className="flex w-full items-center gap-3 rounded-2xl bg-neutral-100 p-3 text-left" onClick={() => open(o.id)}>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-neutral-900">{o.name}</span>
            <Macros {...o.totals} />
            <OptionItems items={o.items} />
            <span className="mt-1 block truncate text-[11px] font-semibold text-accent-700">
              {daysOf(o.id).length === 7
                ? t.nutrition.plan.suggestedEveryDay
                : daysOf(o.id).length
                  ? t.nutrition.plan.suggestedOn(daysOf(o.id).join(' · '))
                  : t.nutrition.plan.neverSuggested}
            </span>
          </span>
          <span className="shrink-0 text-xs font-semibold text-accent-700">{t.common.edit}</span>
        </button>
      ))}
      <Button
        variant="secondary"
        className="w-full"
        disabled={create.isPending}
        onClick={() => create.mutate({ mealSlot: slot, name }, { onSuccess: (o) => open(o.id) })}
      >
        {t.nutrition.plan.newOption}
      </Button>
    </div>
  )
}

// Rename or delete this plan, switch to another one, or start a new one.
function ManagePlan({ full, onClose, onNew }: { full: FullPlan; onClose: () => void; onNew: () => void }) {
  const { plan } = full
  const save = useSavePlan(plan.id)
  const remove = useDeletePlan()
  const { data } = usePlans()
  const activate = useActivatePlan()
  const others = (data ?? []).filter((p) => p.id !== plan.id)

  return (
    <div className="space-y-4">
      <PlanForm initial={plan} submitting={save.isPending} error={save.error?.message} onSubmit={(input) => save.mutate(input, { onSuccess: onClose })} />
      {others.length > 0 && (
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">{t.nutrition.plan.otherPlans}</p>
          <ul className="divide-y divide-neutral-200 text-sm">
            {others.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-1.5">
                <span className="truncate text-neutral-900">{p.name}</span>
                <button
                  type="button"
                  className="h-11 shrink-0 rounded-full bg-neutral-100 px-4 text-xs font-bold text-neutral-800 uppercase"
                  disabled={activate.isPending}
                  onClick={() => activate.mutate(p.id, { onSuccess: onClose })}
                >
                  {t.nutrition.plan.activate}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Button variant="secondary" className="w-full" onClick={onNew}>
        {t.nutrition.plan.newPlan}
      </Button>
      <Button
        variant="danger"
        className="w-full"
        disabled={remove.isPending}
        onClick={() =>
          ask(t.nutrition.plan.deleteAsk(plan.name), { message: t.nutrition.plan.deleteMessage }).then((ok) => {
            if (!ok) return
            onClose()
            remove.mutate(plan.id)
          })
        }
      >
        {t.nutrition.plan.delete}
      </Button>
    </div>
  )
}
