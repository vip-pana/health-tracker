import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { MealCard } from '@/web/components/MealCard'
import { Arrow, CenterHeader, OneScreen, OneScreenSkeleton, Rows } from '@/web/components/OneScreen'
import { MACRO_BG, Metric, Ring } from '@/web/components/ui'
import { MEAL_SLOTS, addDays, catchUpFactor, rankOptions, sumMacros, weekdayOf, type MealSlot } from '@/shared/nutrition'
import { useCoachStatus } from '@/web/lib/coach'
import { dayQuery, formatDay, todayISO, useDay, useSetDayType, type DayView } from '@/web/lib/diary'
import { prefetch } from '@/web/lib/query'
import { t } from '@/web/lib/i18n'

export const Route = createFileRoute('/alimentazione')({
  validateSearch: (s: Record<string, unknown>): { d?: string } => (typeof s.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.d) ? { d: s.d } : {}),
  loaderDeps: ({ search }) => ({ d: search.d }),
  loader: ({ deps }) => prefetch(dayQuery(deps.d ?? todayISO())),
  component: Today,
})

function Today() {
  const { d } = Route.useSearch()
  const date = d ?? todayISO()
  const navigate = useNavigate()
  const go = (n: number) => {
    const next = addDays(date, n)
    navigate({ to: '/alimentazione', search: next === todayISO() ? {} : { d: next } })
  }
  const { data, isLoading, error } = useDay(date)

  return (
    <OneScreen>
      <CenterHeader
        title={date === todayISO() ? t.common.today : date === addDays(todayISO(), -1) ? t.common.yesterday : t.nutrition.today.diary}
        subtitle={formatDay(date)}
        left={<Arrow dir="prev" label={t.nutrition.today.prevDay} onClick={() => go(-1)} />}
        right={<Arrow dir="next" label={t.nutrition.today.nextDay} onClick={() => go(1)} />}
      />

      {isLoading ? (
        <OneScreenSkeleton rows={MEAL_SLOTS.length} />
      ) : error || !data ? (
        <p className="text-sm text-red-600">{error?.message ?? t.nutrition.error}</p>
      ) : (
        <Day day={data} />
      )}
    </OneScreen>
  )
}

const DAY_TYPES = ['normale', 'allenamento'] as const

function Day({ day }: { day: DayView }) {
  const setType = useSetDayType(day.date)
  const eaten = sumMacros(day.entries)
  const target = day.target
  const remaining = target ? Math.round(target.kcal - eaten.kcal) : null

  // Re-planning: rank the options of slots with nothing eaten yet against what is left.
  const slots = day.plan?.slots ?? []
  const open = slots.filter((s) => !day.entries.some((e) => e.mealSlot === s.slot) && !day.skipped.includes(s.slot))
  const fits =
    remaining !== null
      ? rankOptions(
          remaining,
          open.map((s) => ({ slot: s.slot, options: s.options.map((o) => ({ id: o.id, kcal: o.totals.kcal })) })),
        )
      : new Map()

  // Skipped meals: the meals still to eat grow (up to +40%) so the day still reaches its target.
  const plannedLeft = open.reduce((sum, s) => {
    const o = s.options.find((x) => x.id === day.suggestions[s.slot]) ?? s.options[0]
    return sum + (o?.totals.kcal ?? 0)
  }, 0)
  const scale = remaining !== null ? catchUpFactor(remaining, plannedLeft, day.skipped.length > 0) : 1

  // Today only: the meal of the current hour is marked in the list.
  const likely = day.date === todayISO() ? slotAt(new Date().getHours()) : null

  return (
    <>
      {target ? (
        // Compact on purpose: the meals below are what the page is for.
        <div className="shrink-0 space-y-3 rounded-3xl bg-neutral-50 p-4">
          <div className="flex items-center gap-4">
            <Ring value={eaten.kcal / target.kcal} size={92}>
              <p
                className={
                  remaining! < 0 ? 'font-display text-3xl leading-none font-extrabold text-amber-500' : 'font-display text-3xl leading-none font-extrabold'
                }
              >
                {Math.abs(remaining!)}
              </p>
              <p className="mt-0.5 text-[9px] leading-tight font-semibold tracking-wider text-neutral-500 uppercase">
                kcal
                <br />
                {remaining! < 0 ? t.nutrition.today.over : t.nutrition.today.left}
              </p>
            </Ring>
            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">{t.nutrition.today.eaten}</p>
                <p className="text-sm text-neutral-500">
                  <b className="font-display text-3xl leading-none font-extrabold text-neutral-900">{Math.round(eaten.kcal)}</b> kcal
                </p>
              </div>
              <p className="text-xs text-neutral-500">
                {t.nutrition.target} <b className="font-semibold text-neutral-800">{target.kcal} kcal</b>
              </p>
              {/* The target depends on the kind of day: the switch sits under it. */}
              <div className="flex rounded-full bg-neutral-100 p-0.5 text-xs">
                {DAY_TYPES.map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setType.mutate(value)}
                    className={
                      day.dayType === value
                        ? 'flex-1 rounded-full bg-neutral-900 py-1 font-semibold text-neutral-50'
                        : 'flex-1 rounded-full py-1 font-semibold text-neutral-500'
                    }
                  >
                    {t.nutrition.today.dayTypes[value]}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {/* Full names: P, C and G alone were not clear. */}
          <div className="grid grid-cols-3 gap-3">
            <MacroBar label={t.nutrition.macros.protein} color={MACRO_BG.protein} value={eaten.protein} target={target.protein} />
            <MacroBar label={t.nutrition.macros.carbs} color={MACRO_BG.carbs} value={eaten.carbs} target={target.carbs} />
            <MacroBar label={t.nutrition.macros.fat} color={MACRO_BG.fat} value={eaten.fat} target={target.fat} />
          </div>
        </div>
      ) : (
        <div className="shrink-0 space-y-3 rounded-3xl bg-neutral-50 p-5">
          <Metric value={Math.round(eaten.kcal)} label={t.nutrition.today.kcalEaten} size="lg" />
          <p className="text-sm text-neutral-600">
            <Link to="/profilo" className="font-semibold text-accent-700">
              {t.nutrition.today.noTargetLink}
            </Link>
            {t.nutrition.today.noTargetRest}
          </p>
        </div>
      )}

      {day.date === todayISO() && weekdayOf(day.date) === 7 && <ReviewReminder />}

      <Rows count={MEAL_SLOTS.length}>
        {MEAL_SLOTS.map((slot) => (
          <MealCard
            key={`${day.date}-${slot}`}
            date={day.date}
            slot={slot}
            entries={day.entries.filter((e) => e.mealSlot === slot)}
            options={slots.find((s) => s.slot === slot)?.options ?? []}
            suggestedId={day.suggestions[slot]}
            fits={fits.get(slot)}
            now={slot === likely}
            skipped={day.skipped.includes(slot)}
            scale={scale}
          />
        ))}
      </Rows>
    </>
  )
}

// Sundays: nudge the weekly review unless one was done in the last 6 days.
function ReviewReminder() {
  const { data } = useCoachStatus()
  const [now] = useState(() => Date.now())
  if (!data?.enabled || !data.hasTargets) return null
  if (data.lastReviewAt && now - new Date(data.lastReviewAt).getTime() < 6 * 86_400_000) return null
  return (
    <Link to="/coach/chat" className="block shrink-0 truncate rounded-full bg-accent-50 px-4 py-1.5 text-center text-xs text-accent-800 ring-1 ring-accent-200">
      {t.nutrition.today.reviewBefore}
      <b>{t.nutrition.today.reviewBold}</b>
      {t.nutrition.today.reviewAfter}
    </Link>
  )
}

// One macro of the day: full name, eaten of target in grams (amber past 100%), a thin bar in the
// macro's color (the same colors split the bars of Storico).
function MacroBar({ label, color, value, target }: { label: string; color: string; value: number; target: number }) {
  const over = value > target
  return (
    <div className="min-w-0 space-y-1">
      <p className="flex items-center gap-1.5 truncate text-[11px] font-semibold text-neutral-500">
        <span className={`size-1.5 shrink-0 rounded-full ${color}`} />
        {label}
      </p>
      <p className="text-xs leading-none">
        <b className={over ? 'font-semibold text-amber-600' : 'font-semibold text-neutral-900'}>{Math.round(value)}</b>
        <span className="text-neutral-400">{t.nutrition.today.ofGrams(Math.round(target))}</span>
      </p>
      <div className="h-1.5 overflow-hidden rounded-full bg-neutral-200">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, (value / target) * 100)}%` }} />
      </div>
    </div>
  )
}

// The meal you are most likely logging at this hour.
function slotAt(hour: number): MealSlot {
  if (hour >= 5 && hour < 10) return 'colazione'
  if (hour >= 10 && hour < 12) return 'spuntino'
  if (hour >= 12 && hour < 15) return 'pranzo'
  if (hour >= 15 && hour < 18) return 'merenda'
  return 'cena'
}
