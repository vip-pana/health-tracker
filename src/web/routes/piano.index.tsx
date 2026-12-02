import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { IconPlus, IconSparkle } from '@/web/components/icons'
import { ActiveDuration, usedRange } from '@/web/components/ActiveDuration'
import { PlanForm } from '@/web/components/PlanForm'
import { Sheet } from '@/web/components/Sheet'
import { ShowMore, Skeleton, SkeletonGroup, useShowMore } from '@/web/components/ui'
import { activePlanQuery, plansQuery, useActivatePlan, useActivePlan, usePlans, useSavePlan, type FullPlan, type PlanSummary } from '@/web/lib/plans'
import { prefetch } from '@/web/lib/query'
import { t } from '@/web/lib/i18n'

const w = t.nutrition.plans

export const Route = createFileRoute('/piano/')({ loader: () => Promise.all([prefetch(plansQuery()), prefetch(activePlanQuery())]), component: Plans })

// "1771–1853 kcal · 8 opzioni": what a plan is, in one line.
const facts = (p: PlanSummary) => (p.options ? `${w.kcalDay(p.kcalMin, p.kcalMax)} · ${t.nutrition.plan.optionCount(p.options)}` : t.nutrition.plan.noOptions)

/*
  Same look as Schede: the active plan is a big card with a row per meal (how many options, their kcal),
  the others a card of rows with "Attiva" to switch. A plan opens on its own page.
*/
function Plans() {
  const list = usePlans()
  const full = useActivePlan()
  const others = list.data?.filter((p) => !p.isActive) ?? []
  const [adding, setAdding] = useState(false)

  return (
    <section className="space-y-3">
      <header className="flex items-center justify-between">
        <h1>{w.title}</h1>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="hit flex items-center gap-1.5 rounded-full bg-accent-600 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase"
        >
          <IconPlus className="size-4" />
          {w.new}
        </button>
      </header>
      {list.isLoading || full.isLoading ? (
        <SkeletonGroup className="space-y-3">
          <Skeleton className="h-72 w-full rounded-3xl" />
          <Skeleton className="h-36 w-full rounded-3xl" />
        </SkeletonGroup>
      ) : !list.data?.length ? (
        <p className="rounded-3xl bg-neutral-50 p-5 text-sm text-neutral-600">{w.empty}</p>
      ) : (
        <>
          {full.data && <ActiveCard full={full.data} summary={list.data.find((p) => p.isActive)} />}
          {others.length > 0 && <OthersCard plans={others} title={full.data ? w.others : w.all} />}
        </>
      )}
      {adding && <NewPlan onClose={() => setAdding(false)} />}
    </section>
  )
}

/*
  Plans mostly come from the coach (the chat opens with the request already written) or from the
  person's nutritionist (copied from a PDF, photos or text, as the trainer's program); an empty one is
  for writing the options by hand.
*/
function NewPlan({ onClose }: { onClose: () => void }) {
  const [blank, setBlank] = useState(false)
  const create = useSavePlan()
  const navigate = useNavigate()
  const row = 'flex w-full items-center gap-3 rounded-2xl bg-neutral-100 px-4 py-3 text-left transition active:opacity-60'
  const badge = 'grid size-10 shrink-0 place-items-center rounded-2xl bg-neutral-50'
  return (
    <Sheet title={w.newTitle} onClose={onClose}>
      {blank ? (
        <PlanForm
          submitting={create.isPending}
          error={create.error?.message}
          onSubmit={(input) => create.mutate(input, { onSuccess: (p) => navigate({ to: '/piano/$planId', params: { planId: String(p.id) } }) })}
        />
      ) : (
        <ul className="space-y-2">
          <li>
            <Link to="/coach/chat" search={{ testo: w.askText }} className={row}>
              <span className={`${badge} text-accent-600`}>
                <IconSparkle className="size-5" />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold text-neutral-900">{w.fromCoachOption.label}</span>
                <span className="block text-xs text-neutral-500">{w.fromCoachOption.hint}</span>
              </span>
            </Link>
          </li>
          <li>
            <Link to="/piano/importa" className={row}>
              <span className={`${badge} text-[11px] font-extrabold text-neutral-700`}>PDF</span>
              <span className="min-w-0">
                <span className="block font-semibold text-neutral-900">{w.fromDietitianOption.label}</span>
                <span className="block text-xs text-neutral-500">{w.fromDietitianOption.hint}</span>
              </span>
            </Link>
          </li>
          <li>
            <button type="button" className={row} onClick={() => setBlank(true)}>
              <span className={`${badge} text-lg font-bold text-neutral-700`}>+</span>
              <span className="min-w-0">
                <span className="block font-semibold text-neutral-900">{w.blankOption.label}</span>
                <span className="block text-xs text-neutral-500">{w.blankOption.hint}</span>
              </span>
            </button>
          </li>
        </ul>
      )}
    </Sheet>
  )
}

function ActiveCard({ full, summary }: { full: FullPlan; summary?: PlanSummary }) {
  const { plan, slots } = full
  return (
    <Link
      to="/piano/$planId"
      params={{ planId: String(plan.id) }}
      className="block space-y-3 rounded-3xl bg-neutral-50 p-5 ring-1 ring-accent-200 transition active:opacity-80"
    >
      <div>
        <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{w.active}</p>
        <p className="font-display text-3xl leading-none font-extrabold uppercase">{plan.name}</p>
        {summary && <p className="mt-1 text-xs text-neutral-500">{facts(summary)}</p>}
      </div>
      <ActiveDuration since={plan.activeSince} weeks={plan.weeks} feminine={false} />
      <ul className="divide-y divide-neutral-200">
        {slots.map(({ slot, options }) => {
          const kcal = options.map((o) => Math.round(o.totals.kcal))
          const min = Math.min(...kcal)
          const max = Math.max(...kcal)
          return (
            <li key={slot} className="flex items-center gap-3 py-2 first:pt-0">
              <span className="w-20 shrink-0 rounded-full bg-accent-100 py-1 text-center text-[11px] font-bold text-accent-700 uppercase">
                {t.labels.slots[slot]}
              </span>
              <span className={`min-w-0 flex-1 text-sm font-semibold ${options.length ? 'text-neutral-900' : 'text-neutral-400'}`}>
                {options.length ? t.nutrition.plan.optionCount(options.length) : t.nutrition.plan.noOptions}
              </span>
              {options.length > 0 && (
                <span className="flex shrink-0 items-baseline gap-1.5">
                  <span className="font-display text-2xl leading-none font-extrabold text-neutral-900 tabular-nums">{min === max ? min : `${min}–${max}`}</span>
                  <span className="text-[11px] font-medium text-neutral-500">kcal</span>
                </span>
              )}
            </li>
          )
        })}
      </ul>
      <p className="text-xs font-semibold text-neutral-700">{w.open} ›</p>
    </Link>
  )
}

function OthersCard({ plans, title }: { plans: PlanSummary[]; title: string }) {
  const activate = useActivatePlan()
  const more = useShowMore(plans)
  return (
    <div className="rounded-3xl bg-neutral-50 px-4 py-3">
      <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{title}</p>
      <ul className="divide-y divide-neutral-200">
        {more.shown.map((p) => (
          <li key={p.id} className="flex items-center gap-3">
            {/* The whole row opens the plan, not only its text. */}
            <Link to="/piano/$planId" params={{ planId: String(p.id) }} className="min-w-0 flex-1 py-2.5 transition active:opacity-60">
              <span className="block text-sm font-semibold text-neutral-900">{p.name}</span>
              <span className="block text-xs text-neutral-500">{[usedRange(p.activeSince, p.activeUntil), facts(p)].filter(Boolean).join(' · ')}</span>
            </Link>
            <button
              type="button"
              className="hit shrink-0 rounded-full bg-neutral-100 px-3 py-2 text-[11px] font-bold tracking-wide uppercase"
              disabled={activate.isPending}
              onClick={() => activate.mutate(p.id)}
            >
              {w.activate}
            </button>
          </li>
        ))}
      </ul>
      <ShowMore hidden={more.hidden} all={more.all} onToggle={more.toggle} />
    </div>
  )
}
