import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { FoodsLine } from '@/web/components/OptionItems'
import { ActiveDuration, WeeksSheet } from '@/web/components/ActiveDuration'
import { PlanForm } from '@/web/components/PlanForm'
import { ActionMenu, Button, MACRO_BG, MacroBar } from '@/web/components/ui'
import { IconClock, IconList, IconPencil, IconTrash } from '@/web/components/icons'
import { MEAL_SLOTS, sumMacros, weekdayOf, type Macros, type MealSlot } from '@/shared/nutrition'
import { OneScreen, OneScreenSkeleton } from '@/web/components/OneScreen'
import { Sheet } from '@/web/components/Sheet'
import { useProfile } from '@/web/lib/profile'
import { todayISO } from '@/web/lib/diary'
import { useFadeBelow } from '@/web/lib/fade'
import {
  planQuery,
  useActivatePlan,
  useCreateOption,
  useDeletePlan,
  usePlan,
  useSavePlan,
  useSetCell,
  WEEKDAYS,
  WEEKDAYS_SHORT,
  type FullPlan,
  type PlanOption,
} from '@/web/lib/plans'
import { ask } from '@/web/components/Confirm'
import { prefetch } from '@/web/lib/query'
import { t } from '@/web/lib/i18n'

const w = t.nutrition.plan

export const Route = createFileRoute('/piano/$planId/')({ loader: ({ params }) => prefetch(planQuery(Number(params.planId))), component: PlanPage })

const backLink = 'hit -mt-1 self-start text-[11px] font-bold tracking-wider text-neutral-500 uppercase'
const cardClass = 'flex min-h-0 flex-1 flex-col gap-3 rounded-3xl bg-neutral-50 p-5 short:gap-2 short:p-4'
const WEEK = [1, 2, 3, 4, 5, 6, 7]
// The profile's daily target.
type Target = { kcalTarget: number; protein: number; carbs: number; fat: number }

function PlanPage() {
  const { planId } = Route.useParams()
  const { data, isLoading } = usePlan(Number(planId))

  if (isLoading)
    return (
      <OneScreen>
        <Link to="/piano" className={backLink}>
          {t.nutrition.plans.back}
        </Link>
        <OneScreenSkeleton rows={MEAL_SLOTS.length} />
      </OneScreen>
    )
  if (!data)
    return (
      <section className="space-y-3">
        <Link to="/piano" className={backLink}>
          {t.nutrition.plans.back}
        </Link>
        <p className="text-sm text-neutral-500">{t.nutrition.plans.notFound}</p>
      </section>
    )
  return <PlanView key={data.plan.id} full={data} />
}

// What the week suggests: for a weekday, the option of each meal (or none) and the day's total.
function weekOf(full: FullPlan) {
  const byId = new Map(full.slots.flatMap((s) => s.options).map((o) => [o.id, o]))
  return WEEK.map((weekday) => {
    const meals = MEAL_SLOTS.map((slot) => {
      const id = full.schedule.find((c) => c.weekday === weekday && c.mealSlot === slot)?.mealOptionId
      return { slot, option: id ? byId.get(id) : undefined }
    })
    return { weekday, meals, totals: sumMacros(meals.flatMap((m) => (m.option ? [m.option.totals] : []))) }
  })
}
type Day = ReturnType<typeof weekOf>[number]

// Off the target by more than 10%: the same line as the history's days.
const off = (kcal: number, target?: number) => !!target && Math.abs(kcal - target) > target * 0.1

/*
  Laid out as a training program: the name, "← Piani", a strip with "Piano" (the overview) and the seven
  days with their kcal, then one card. The overview: target and the week's average, the average macros
  against the targets, a row per day; at the bottom the shopping list (or "Attiva questo piano"). A day:
  its meals with the suggested option; a meal opens the options of that meal to pick the day's one.
*/
function PlanView({ full }: { full: FullPlan }) {
  const { plan } = full
  const [selected, setSelected] = useState<number | null>(null)
  const [picking, setPicking] = useState<{ weekday: number; slot: MealSlot } | null>(null)
  const target = useProfile().data?.targets ?? undefined
  const week = weekOf(full)
  const today = weekdayOf(todayISO())
  const day = selected == null ? null : week[selected - 1]!

  return (
    <OneScreen>
      <div className="shrink-0 space-y-1">
        {/* The whole name, on two lines if it needs them. */}
        <h1 className="line-clamp-2 text-4xl leading-none short:text-3xl">{plan.name}</h1>
        <Link to="/piano" className={`${backLink} block`}>
          {t.nutrition.plans.back}
        </Link>
      </div>
      <WeekStrip week={week} selected={selected} today={today} target={target?.kcalTarget} onSelect={setSelected} />
      {day ? (
        <DayCard day={day} today={day.weekday === today} target={target} onMeal={(slot) => setPicking({ weekday: day.weekday, slot })} />
      ) : (
        <Overview full={full} week={week} today={today} target={target} onDay={setSelected} />
      )}
      {picking && (
        <Sheet title={w.mealOn(t.labels.slots[picking.slot], WEEKDAYS[picking.weekday - 1]!)} onClose={() => setPicking(null)}>
          <PickOption full={full} weekday={picking.weekday} slot={picking.slot} onDone={() => setPicking(null)} />
        </Sheet>
      )}
    </OneScreen>
  )
}

// As the program's DayStrip: "Piano" as wide as its word, the seven days share the rest; today has a dot in its corner.
function WeekStrip({
  week,
  selected,
  today,
  target,
  onSelect,
}: {
  week: Day[]
  selected: number | null
  today: number
  target?: number
  onSelect: (weekday: number | null) => void
}) {
  const chip = (key: string | number, top: string, main: ReactNode, on: boolean, onClick: () => void, label: string, dot = false, warn = false, unit = '') => (
    <button
      key={key}
      type="button"
      aria-label={label}
      aria-pressed={on}
      onClick={onClick}
      className={`relative flex min-w-0 flex-col items-center rounded-xl px-1 pt-1.5 pb-1.5 text-[10px] font-bold tracking-wide uppercase transition first:min-w-11 first:px-2 short:pt-1 short:pb-0.5 ${
        on ? 'bg-accent-600 text-white' : 'bg-accent-100 text-accent-700'
      }`}
    >
      {top}
      <span className={`flex h-[1.4em] items-center font-display text-base leading-tight font-extrabold tabular-nums ${!on && warn ? 'text-amber-600' : ''}`}>
        {main}
      </span>
      {/* A bare number reads as nothing: the days say what it is. "Piano" keeps the line empty, so all chips match. */}
      <span className="text-[9px] leading-none font-semibold tracking-normal lowercase opacity-80">{unit || '\u00a0'}</span>
      {dot && <span className={`absolute top-1 right-1 size-1.5 rounded-full ${on ? 'bg-white' : 'bg-accent-600'}`} />}
    </button>
  )
  return (
    <div className="grid shrink-0 grid-cols-[auto_repeat(7,minmax(0,1fr))] gap-1">
      {chip('plan', w.planChip, <IconList className="size-5" />, selected == null, () => onSelect(null), w.overview)}
      {week.map((d) => {
        const kcal = Math.round(d.totals.kcal)
        return chip(
          d.weekday,
          WEEKDAYS_SHORT[d.weekday - 1]!.replace('.', ''),
          kcal || '–',
          selected === d.weekday,
          () => onSelect(d.weekday),
          WEEKDAYS[d.weekday - 1]!,
          d.weekday === today,
          off(kcal, target),
          kcal ? 'kcal' : '',
        )
      })}
    </div>
  )
}

// "+105 kcal" against the target, amber past 10%; nothing without a target.
function Delta({ kcal, target }: { kcal: number; target?: number }) {
  if (!target) return null
  const d = Math.round(kcal - target)
  return <span className={off(kcal, target) ? 'text-amber-600' : 'text-neutral-500'}>{w.delta(d)}</span>
}

function Overview({ full, week, today, target, onDay }: { full: FullPlan; week: Day[]; today: number; target?: Target; onDay: (weekday: number) => void }) {
  const { plan, slots } = full
  const navigate = useNavigate()
  const remove = useDeletePlan()
  const activate = useActivatePlan()
  const [renaming, setRenaming] = useState(false)
  const [settingWeeks, setSettingWeeks] = useState(false)
  const save = useSavePlan(plan.id)
  const setWeeks = (weeks: number) => save.mutate({ name: plan.name, weeks }, { onSuccess: () => setSettingWeeks(false) })
  const [body, fade] = useFadeBelow<HTMLDivElement>(`plan-${plan.id}`)
  const avg = (key: keyof Macros) => week.reduce((n, d) => n + d.totals[key], 0) / 7
  const options = slots.reduce((n, s) => n + s.options.length, 0)
  // As the program card says what it is: one accent line in capitals.
  const meta = [
    plan.isActive ? t.nutrition.plans.active : t.nutrition.plans.notActive,
    w.meals(slots.filter((s) => s.options.length).length),
    w.optionCount(options),
  ].join(' · ')

  return (
    <div className={cardClass}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-bold tracking-wider text-accent-600 uppercase">{meta}</p>
          {/* What this card is, not the plan's name again (it is the page title right above). */}
          <p className="font-display text-3xl leading-none font-extrabold uppercase short:text-2xl">{w.overview}</p>
          {target ? (
            <p className="mt-1 text-sm text-neutral-600">
              <span className="font-semibold text-neutral-900">{w.goal}:</span> {target.kcalTarget} kcal · {w.average}{' '}
              <b className={off(avg('kcal'), target.kcalTarget) ? 'font-semibold text-amber-600' : 'font-semibold text-neutral-900'}>
                {Math.round(avg('kcal'))}
              </b>
            </p>
          ) : (
            <Link to="/benvenuto" className="mt-1 block text-xs text-accent-700">
              {w.noTarget}
            </Link>
          )}
        </div>
        <ActionMenu
          label={w.manage}
          items={[
            { label: w.rename, icon: <IconPencil />, onSelect: () => setRenaming(true) },
            { label: t.duration.setWeeks, icon: <IconClock />, onSelect: () => setSettingWeeks(true) },
            {
              label: w.delete,
              icon: <IconTrash />,
              danger: true,
              onSelect: () =>
                void ask(w.deleteAsk(plan.name), { message: w.deleteMessage }).then((ok) => {
                  if (!ok) return
                  // Leave first: refetching a plan that no longer exists would retry for seconds.
                  void navigate({ to: '/piano', replace: true })
                  remove.mutate(plan.id)
                }),
            },
          ]}
        />
      </div>
      {plan.isActive && (
        <div className="shrink-0">
          <ActiveDuration
            since={plan.activeSince}
            weeks={plan.weeks}
            feminine={false}
            actions={{
              onExtend: () => setWeeks((plan.weeks ?? 0) + 2),
              onSetWeeks: () => setSettingWeeks(true),
              coachText: t.duration.askPlan,
              busy: save.isPending,
            }}
          />
        </div>
      )}
      {target && (
        <div className="grid shrink-0 grid-cols-3 gap-3">
          <MacroBar label={t.nutrition.macros.protein} color={MACRO_BG.protein} value={avg('protein')} target={target.protein} />
          <MacroBar label={t.nutrition.macros.carbs} color={MACRO_BG.carbs} value={avg('carbs')} target={target.carbs} />
          <MacroBar label={t.nutrition.macros.fat} color={MACRO_BG.fat} value={avg('fat')} target={target.fat} />
        </div>
      )}
      <div ref={body} className="no-scrollbar min-h-0 flex-1 overflow-y-auto" style={fade}>
        <ul className="divide-y divide-neutral-200">
          {week.map((d) => (
            <li key={d.weekday}>
              <button type="button" onClick={() => onDay(d.weekday)} className="flex w-full items-center gap-3 py-2 text-left short:py-1.5">
                <span className="w-11 shrink-0 rounded-full bg-accent-100 py-1 text-center text-[11px] font-bold tracking-wide text-accent-700 uppercase">
                  {WEEKDAYS_SHORT[d.weekday - 1]!.replace('.', '')}
                </span>
                <span className="min-w-0 flex-1 text-xs">
                  <Delta kcal={d.totals.kcal} target={target?.kcalTarget} />
                  {d.weekday === today && <span className="ml-1.5 font-bold text-accent-700">· {w.today}</span>}
                </span>
                <span className="flex shrink-0 items-baseline gap-1">
                  <span className="font-display text-xl leading-none font-extrabold text-neutral-900 tabular-nums">{Math.round(d.totals.kcal)}</span>
                  <span className="text-[11px] text-neutral-500">kcal</span>
                </span>
                <span className="shrink-0 text-neutral-400">›</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {plan.isActive ? (
        // The shopping list comes from the active plan: it lives here, not in the bottom bar.
        <Link to="/spesa" className="block shrink-0 rounded-full bg-neutral-100 py-3 text-center text-sm font-bold text-neutral-800 short:py-2.5">
          {w.shoppingList}
        </Link>
      ) : (
        <Button variant="secondary" className="w-full short:py-2.5" disabled={activate.isPending} onClick={() => activate.mutate(plan.id)}>
          {t.nutrition.plans.makeActive}
        </Button>
      )}
      {settingWeeks && <WeeksSheet current={plan.weeks} feminine={false} onPick={setWeeks} onClose={() => setSettingWeeks(false)} />}
      {renaming && (
        <Sheet title={w.rename} onClose={() => setRenaming(false)}>
          <RenamePlan full={full} onDone={() => setRenaming(false)} />
        </Sheet>
      )}
    </div>
  )
}

function RenamePlan({ full, onDone }: { full: FullPlan; onDone: () => void }) {
  const save = useSavePlan(full.plan.id)
  return (
    <PlanForm initial={full.plan} submitting={save.isPending} error={save.error?.message} onSubmit={(input) => save.mutate(input, { onSuccess: onDone })} />
  )
}

// One day of the week: its meals with the suggested option (whole names) and kcal, the day against the target.
function DayCard({ day, today, target, onMeal }: { day: Day; today: boolean; target?: Target; onMeal: (slot: MealSlot) => void }) {
  const set = day.meals.filter((m) => m.option).length
  return (
    <div className={cardClass}>
      <div className="min-w-0">
        <p className="truncate text-[11px] font-bold tracking-wider text-accent-600 uppercase">
          {[today && w.todayCap, w.meals(set)].filter(Boolean).join(' · ')}
        </p>
        <p className="font-display text-3xl leading-none font-extrabold uppercase short:text-2xl">{WEEKDAYS[day.weekday - 1]}</p>
        <p className="mt-1 text-sm text-neutral-600">
          <b className="font-display text-2xl leading-none font-extrabold text-neutral-900 tabular-nums">{Math.round(day.totals.kcal)}</b> kcal
          {target && (
            <>
              {' '}
              · {w.goal.toLowerCase()} {target.kcalTarget} (<Delta kcal={day.totals.kcal} target={target.kcalTarget} />)
            </>
          )}
        </p>
      </div>
      {target && (
        <div className="grid shrink-0 grid-cols-3 gap-3">
          <MacroBar label={t.nutrition.macros.protein} color={MACRO_BG.protein} value={day.totals.protein} target={target.protein} />
          <MacroBar label={t.nutrition.macros.carbs} color={MACRO_BG.carbs} value={day.totals.carbs} target={target.carbs} />
          <MacroBar label={t.nutrition.macros.fat} color={MACRO_BG.fat} value={day.totals.fat} target={target.fat} />
        </div>
      )}
      <ul className="no-scrollbar min-h-0 flex-1 divide-y divide-neutral-200 overflow-y-auto">
        {day.meals.map(({ slot, option }) => (
          <li key={slot}>
            <button type="button" onClick={() => onMeal(slot)} className="flex w-full items-center gap-3 py-2.5 text-left short:py-1.5">
              <span className="w-20 shrink-0 rounded-full bg-accent-100 py-1 text-center text-[11px] font-bold tracking-wide text-accent-700 uppercase">
                {t.labels.slots[slot]}
              </span>
              <span className={`min-w-0 flex-1 text-sm font-semibold ${option ? 'text-neutral-900' : 'text-neutral-400'}`}>
                {option ? option.name : w.noSuggestion}
              </span>
              {option && (
                <span className="flex shrink-0 items-baseline gap-1">
                  <span className="font-display text-lg leading-none font-extrabold text-neutral-900 tabular-nums">{Math.round(option.totals.kcal)}</span>
                  <span className="text-[11px] text-neutral-500">kcal</span>
                </span>
              )}
              <span className="shrink-0 text-neutral-400">›</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="shrink-0 text-xs leading-snug text-neutral-500 short:hidden">{w.dayNote}</p>
    </div>
  )
}

/*
  A meal of one day: the options of that meal (they hold on every day), the day's one marked. A tap
  makes it the day's suggestion; "Modifica" changes its foods (on every day it is suggested).
*/
function PickOption({ full, weekday, slot, onDone }: { full: FullPlan; weekday: number; slot: MealSlot; onDone: () => void }) {
  const { plan, slots, schedule } = full
  const options = slots.find((s) => s.slot === slot)?.options ?? []
  const current = schedule.find((c) => c.weekday === weekday && c.mealSlot === slot)?.mealOptionId
  const setCell = useSetCell(plan.id)
  const create = useCreateOption(plan.id)
  const navigate = useNavigate()
  const open = (optionId: number) => navigate({ to: '/piano/$planId/opzioni/$optionId', params: { planId: String(plan.id), optionId: String(optionId) } })
  const daysOf = (id: number) =>
    schedule
      .filter((c) => c.mealSlot === slot && c.mealOptionId === id)
      .map((c) => c.weekday)
      .sort((a, b) => a - b)
  const daysText = (o: PlanOption) => {
    const days = daysOf(o.id)
    return days.length === 7
      ? w.suggestedEveryDay
      : days.length
        ? w.suggestedOn(days.map((d) => WEEKDAYS_SHORT[d - 1]!.replace('.', '')).join(' · '))
        : w.neverSuggested
  }
  // Next free letter: "Pranzo A", "Pranzo B", …
  const name = `${t.labels.slots[slot]} ${String.fromCharCode(65 + options.length)}`

  return (
    <div className="space-y-2">
      <p className="text-xs text-neutral-500">{options.length ? w.pickIntro(WEEKDAYS[weekday - 1]!) : w.noOptionsForSlot}</p>
      {setCell.error && <p className="text-sm text-red-600">{setCell.error.message}</p>}
      {options.map((o) => {
        const on = o.id === current
        return (
          <div key={o.id} className={`rounded-2xl p-3 ${on ? 'bg-accent-50 ring-1 ring-accent-200' : 'bg-neutral-100'}`}>
            <button
              type="button"
              className="block w-full space-y-1 text-left"
              disabled={setCell.isPending}
              onClick={() => (on ? onDone() : setCell.mutate({ weekday, mealSlot: slot, mealOptionId: o.id }, { onSuccess: onDone }))}
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-semibold text-neutral-900">
                  {on && '✓ '}
                  {o.name}
                </span>
                <span className="shrink-0 text-xs text-neutral-500">
                  <b className="font-display text-lg leading-none font-extrabold text-neutral-900 tabular-nums">{Math.round(o.totals.kcal)}</b> kcal
                </span>
              </span>
              <FoodsLine items={o.items} />
            </button>
            <div className="mt-1.5 flex items-center justify-between gap-3">
              <span className={`text-[10px] font-bold tracking-wider uppercase ${on ? 'text-accent-700' : 'text-neutral-500'}`}>{daysText(o)}</span>
              <button type="button" className="hit shrink-0 text-xs font-semibold text-accent-700" onClick={() => open(o.id)}>
                {t.common.edit}
              </button>
            </div>
          </div>
        )
      })}
      <Button
        variant="secondary"
        className="w-full"
        disabled={create.isPending}
        onClick={() => create.mutate({ mealSlot: slot, name }, { onSuccess: (o) => open(o.id) })}
      >
        {w.newOption}
      </Button>
    </div>
  )
}
