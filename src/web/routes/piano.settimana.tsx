import { Link, createFileRoute } from '@tanstack/react-router'
import { MEAL_SLOTS } from '@/shared/nutrition'
import { WEEKDAYS, useActivePlan, useSetCell, type FullPlan } from '@/web/lib/plans'
import { useProfile } from '@/web/lib/profile'
import { Loading } from '@/web/components/ui'
import { t } from '@/web/lib/i18n'

export const Route = createFileRoute('/piano/settimana')({ component: WeekPage })

function WeekPage() {
  const { data, isLoading } = useActivePlan()
  if (isLoading) return <Loading />
  if (!data) return <p className="text-sm text-neutral-500">{t.nutrition.plan.noActive}</p>
  return <WeekGrid full={data} />
}

// Weekly suggestions: one card per weekday, one select per meal. Total vs target per day.
function WeekGrid({ full }: { full: FullPlan }) {
  const { plan, slots, schedule } = full
  const setCell = useSetCell(plan.id)
  const target = useProfile().data?.targets?.kcalTarget ?? null
  const optionsOf = (slot: string) => slots.find((s) => s.slot === slot)?.options ?? []
  const cell = (weekday: number, slot: string) => schedule.find((c) => c.weekday === weekday && c.mealSlot === slot)?.mealOptionId

  return (
    <section className="space-y-4">
      <Link to="/piano" className="text-sm text-neutral-500">
        {t.nutrition.plan.back}
      </Link>
      <h1>{t.nutrition.plan.week}</h1>
      <p className="text-sm text-neutral-500">{t.nutrition.plan.weekIntro}</p>
      {setCell.error && <p className="text-sm text-red-600">{setCell.error.message}</p>}

      {WEEKDAYS.map((label, i) => {
        const weekday = i + 1
        const total = MEAL_SLOTS.reduce((sum, slot) => {
          const id = cell(weekday, slot)
          return sum + (optionsOf(slot).find((o) => o.id === id)?.totals.kcal ?? 0)
        }, 0)
        const delta = target === null ? 0 : Math.round(total - target)
        return (
          <div key={weekday} className="space-y-2 rounded-2xl bg-neutral-50 p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="font-semibold">{label}</h2>
              <span className="text-sm">
                <b>{Math.round(total)}</b>
                {target !== null ? ` / ${target}` : ''} kcal{' '}
                {total > 0 && target !== null && (
                  <span className={Math.abs(delta) <= (target ?? 0) * 0.05 ? 'text-accent-700' : 'text-amber-600'}>
                    ({delta > 0 ? '+' : ''}
                    {delta})
                  </span>
                )}
              </span>
            </div>
            {MEAL_SLOTS.map((slot) => (
              <label key={slot} className="flex min-w-0 items-center gap-2 text-sm">
                <span className="w-20 shrink-0 leading-tight text-neutral-500">{t.labels.slots[slot]}</span>
                <select
                  className="w-0 min-w-0 flex-1 truncate rounded-xl border border-neutral-200 bg-neutral-50 px-2 py-1.5 text-neutral-900"
                  value={cell(weekday, slot) ?? ''}
                  onChange={(e) => setCell.mutate({ weekday, mealSlot: slot, mealOptionId: e.target.value ? Number(e.target.value) : null })}
                >
                  <option value="">—</option>
                  {optionsOf(slot).map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} · {Math.round(o.totals.kcal)} kcal
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        )
      })}
    </section>
  )
}
