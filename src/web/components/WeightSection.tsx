import { intl, t } from '@/web/lib/i18n'
import { useState } from 'react'
import { WeightChart } from './WeightChart'
import { shortDate } from './WeekPicker'
import { Loading } from './ui'
import { addDays } from '@/shared/nutrition'
import { todayISO } from '@/web/lib/diary'
import { useWeights } from '@/web/lib/history'
import { signed } from '@/web/lib/progress'

const ALL_PERIODS = (['30', '90', '365'] as const).map((value) => ({ value, label: t.progress.periods[value] }))
type Period = (typeof ALL_PERIODS)[number]['value']

const kg = (n: number) => n.toLocaleString(intl, { maximumFractionDigits: 1 })

/*
  The weight card at the top of Andamento: the 7-day average in big, the change since the first weigh-in,
  the chart (7-day average line + weigh-ins, goal line) and the period below it.
*/
export function WeightSection({ target, current, start }: { target: number | null; current: number | null; start: { kg: number; date: string } | null }) {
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
  // The chart starts at the first weigh-in when that is inside the period, so a short history fills it.
  const begin = addDays(to, -(Number(period) - 1))
  const from = first && first > begin ? first : begin

  return (
    <div className="space-y-2 rounded-3xl bg-neutral-50 p-4 pb-3 short:space-y-1.5 short:p-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold tracking-wider text-neutral-500 uppercase">
            {t.progress.weight} · {t.progress.avg7.toLowerCase()}
          </p>
          <p className="font-display text-5xl leading-none font-extrabold short:text-4xl">
            {current !== null ? kg(current) : '—'}
            <span className="ml-1 text-lg font-bold text-neutral-500">kg</span>
          </p>
        </div>
        {start && current !== null && start.date < to && (
          <div className="text-right">
            <p className="font-display text-2xl leading-none font-extrabold text-accent-700">{signed(current - start.kg)} kg</p>
            <p className="text-[10px] font-bold tracking-wider text-neutral-500 uppercase">{t.progress.andamento.sinceDate(shortDate(start.date))}</p>
          </div>
        )}
      </div>
      {isLoading ? (
        <Loading size="sm" />
      ) : (
        <WeightChart weights={data ?? []} from={from} to={to} target={target} height={innerHeight < 720 ? 80 : 120} legend={false} />
      )}
      {PERIODS.length > 1 && (
        <div className="flex rounded-full bg-neutral-100 p-1">
          {PERIODS.map((p) => (
            <button
              key={p.value}
              type="button"
              aria-pressed={p.value === period}
              onClick={() => setPicked(p.value)}
              className={`flex-1 rounded-full py-1.5 text-xs font-bold transition ${p.value === period ? 'bg-neutral-900 text-neutral-50' : 'text-neutral-500'}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
