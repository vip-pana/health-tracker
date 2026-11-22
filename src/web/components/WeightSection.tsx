import { intl, t } from '@/web/lib/i18n'
import { useState } from 'react'
import { WeightChart } from './WeightChart'
import { shortDate as fmt } from './WeekPicker'
import { Loading, Segmented } from './ui'
import { addDays } from '@/shared/nutrition'
import { todayISO } from '@/web/lib/diary'
import { useWeights } from '@/web/lib/history'

const ALL_PERIODS = (['30', '90', '365'] as const).map((value) => ({ value, label: t.progress.periods[value] }))
type Period = (typeof ALL_PERIODS)[number]['value']

// Weight trend with a period picker (7-day average line + weigh-ins).
export function WeightSection({ target, compact }: { target?: number | null; compact?: boolean }) {
  const [picked, setPicked] = useState<Period | null>(null)
  const to = todayISO()
  // The whole year at once (six extra days so the moving average is complete from the first visible day):
  // the periods offered depend on how far back the weigh-ins go.
  const { data, isLoading } = useWeights(addDays(to, -(365 - 1 + 6)), to)
  const first = data?.[0]?.date
  // A longer period only once the weigh-ins go beyond the shorter one: no 1-year chart for three weeks of data.
  const PERIODS = ALL_PERIODS.filter((_, i) => i === 0 || (first !== undefined && first < addDays(to, -(Number(ALL_PERIODS[i - 1]!.value) - 1))))
  const fallback = PERIODS.filter((p) => p.value !== '365').at(-1)!.value
  const period = picked && PERIODS.some((p) => p.value === picked) ? picked : fallback
  const setPeriod = setPicked
  // The chart starts at the first weigh-in when that is inside the period, so a short history fills it.
  const start = addDays(to, -(Number(period) - 1))
  const from = first && first > start ? first : start
  const last = data?.at(-1)

  const chart = isLoading ? (
    <Loading size="sm" />
  ) : (
    <WeightChart weights={data ?? []} from={from} to={to} target={target ?? null} height={compact ? (innerHeight < 700 ? 75 : 120) : undefined} />
  )

  // Compact: the period picker shares the title row, to leave room for other content in the same card.
  if (compact)
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{t.progress.weight}</h2>
          {PERIODS.length > 1 && (
            <div className="flex gap-1">
              {PERIODS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => setPeriod(p.value)}
                  className={
                    p.value === period
                      ? 'rounded-full bg-neutral-900 px-2.5 py-1 text-xs font-semibold text-neutral-50'
                      : 'rounded-full px-2.5 py-1 text-xs font-semibold text-neutral-500'
                  }
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </div>
        {chart}
      </div>
    )

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-semibold">{t.progress.weight}</h2>
        {last && (
          <span className="text-sm text-neutral-500">
            {t.progress.last} <b className="text-neutral-800">{last.weightKg.toLocaleString(intl)} kg</b> · {fmt(last.date)}
          </span>
        )}
      </div>
      {PERIODS.length > 1 && <Segmented value={period} options={PERIODS} onChange={setPeriod} />}
      {chart}
    </div>
  )
}
