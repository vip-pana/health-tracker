import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { DurationNotice } from '@/web/components/ActiveDuration'
import { useState } from 'react'
import { MealCard } from '@/web/components/MealCard'
import { Arrow, CenterHeader, OneScreen, OneScreenSkeleton } from '@/web/components/OneScreen'
import { MACRO_BG, MacroBar, Metric, PillSelect, Ring } from '@/web/components/ui'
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

  const plan = day.plan?.plan
  return (
    <>
      {/* The plan in its last week or over: one line to its page, today only. */}
      {plan && day.date === todayISO() && (
        <DurationNotice
          since={plan.activeSince}
          weeks={plan.weeks}
          feminine={false}
          link={(children, className) => (
            <Link to="/piano/$planId" params={{ planId: String(plan.id) }} className={className}>
              {children}
            </Link>
          )}
        />
      )}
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
            <div className="min-w-0 flex-1 space-y-1.5">
              <div>
                <p className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">{t.nutrition.today.eaten}</p>
                {/* Eaten of target on one line: the target needs no line of its own. */}
                <p className="text-sm text-neutral-500">
                  <b className="font-display text-3xl leading-none font-extrabold text-neutral-900">{Math.round(eaten.kcal)}</b>{' '}
                  {t.nutrition.today.eatenOf(target.kcal)}
                </p>
              </div>
              {/* The target depends on the kind of day: a small pill, as "Medio ▾" in Allenamento (the black
                  switch it replaces was the loudest thing on the page). */}
              <PillSelect
                size="sm"
                label={t.nutrition.today.dayType}
                value={day.dayType}
                options={DAY_TYPES.map((value) => ({ value, label: t.nutrition.today.dayTypeLong[value] }))}
                onChange={(value) => setType.mutate(value)}
              />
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

      {/* Today the meal of now is open with each food (it takes the room left), the others are one line each. */}
      <div className="flex min-h-0 flex-1 flex-col gap-2 short:gap-1.5">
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
            focus={slot === likely}
            today={day.date === todayISO()}
          />
        ))}
      </div>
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
// The meal you are most likely logging at this hour. None between midnight and 5: the new day has
// started, and pointing at its dinner made no sense.
function slotAt(hour: number): MealSlot | null {
  if (hour < 5) return null
  if (hour < 10) return 'colazione'
  if (hour >= 10 && hour < 12) return 'spuntino'
  if (hour >= 12 && hour < 15) return 'pranzo'
  if (hour >= 15 && hour < 18) return 'merenda'
  return 'cena'
}
