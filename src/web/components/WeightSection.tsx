import { intl, t } from '@/web/lib/i18n'
import { useState } from 'react'
import { WeightChart } from './WeightChart'
import { shortDate as fmt } from './WeekPicker'
import { Loading, Segmented } from './ui'
import { addDays } from '@/shared/nutrition'
import { todayISO } from '@/web/lib/diary'
import { useWeights } from '@/web/lib/history'

const PERIODS = (['30', '90', '365'] as const).map((value) => ({ value, label: t.progress.periods[value] }))

// Weight trend with a period picker (7-day average line + weigh-ins).
export function WeightSection({ target, compact }: { target?: number | null; compact?: boolean }) {
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['value']>('90')
  const to = todayISO()
  const from = addDays(to, -(Number(period) - 1))
  // Six extra days so the moving average is complete from the first visible day.
  const { data, isLoading } = useWeights(addDays(from, -6), to)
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
      <Segmented value={period} options={[...PERIODS]} onChange={setPeriod} />
      {chart}
    </div>
  )
}
