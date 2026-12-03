import { intl, t } from '@/web/lib/i18n'
import { useState } from 'react'
import { movingAverage } from '@/shared/stats'
import type { WeighIn } from '@/web/lib/history'

const W = 340
const TALL = 160
const PAD = { top: 10, right: 8, bottom: 20, left: 32 }
const day = (date: string) => Date.parse(`${date}T12:00:00Z`) / 86_400_000
const kg = (n: number) => n.toLocaleString(intl, { maximumFractionDigits: 1 })
const short = new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'short', timeZone: 'UTC' })
const label = (date: string) => short.format(new Date(`${date}T12:00:00Z`))

// Weigh-ins as dots, 7-day moving average as the line that matters. Tap a point for its values.
// `weights` may start before `from`: those only feed the average at the left edge.
export function WeightChart({
  weights: all,
  from,
  to,
  target = null,
  height = TALL,
  legend = true,
}: {
  weights: WeighIn[]
  from: string
  to: string
  target?: number | null
  // Drawing height in viewBox units (width is 340): lower = flatter chart.
  height?: number
  // The "7-day average · weigh-in" key above the chart (the Andamento card says it in its title instead).
  legend?: boolean
}) {
  const H = height
  const [active, setActive] = useState<number | null>(null)
  const avgAll = movingAverage(all.map((w) => ({ date: w.date, value: w.weightKg })))
  const shown = all.flatMap((w, i) => (w.date >= from ? [i] : []))
  const weights = shown.map((i) => all[i]!)
  const avg = shown.map((i) => avgAll[i]!)
  if (weights.length === 0) return <p className="text-sm text-neutral-500">{t.progress.noWeighIns}</p>

  const values = weights.map((w) => w.weightKg)
  // The goal stays in view only when it is close enough not to flatten the curve.
  const showTarget = target !== null && Math.abs(target - values.at(-1)!) <= 8
  const lo = Math.floor(Math.min(...values, ...(showTarget ? [target!] : [])) - 0.5)
  const hi = Math.ceil(Math.max(...values, ...(showTarget ? [target!] : [])) + 0.5)
  const x0 = day(from)
  const span = Math.max(1, day(to) - x0)
  const x = (date: string) => PAD.left + ((day(date) - x0) / span) * (W - PAD.left - PAD.right)
  const y = (v: number) => PAD.top + ((hi - v) / (hi - lo)) * (H - PAD.top - PAD.bottom)
  const ticks = [lo, (lo + hi) / 2, hi]
  const line = avg.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join('')
  const sel = active !== null ? { w: weights[active]!, a: avg[active]! } : null

  return (
    <figure className="space-y-2">
      {legend && (
        <div className="flex items-center gap-4 text-xs text-neutral-500">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 rounded bg-accent-600" /> {t.progress.avg7}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block size-2 rounded-full bg-neutral-400" /> {t.progress.weighIn}
          </span>
        </div>
      )}
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={t.progress.chartLabel}>
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} className="stroke-neutral-100" />
              <text x={PAD.left - 4} y={y(tick) + 3} textAnchor="end" className="fill-neutral-400 text-[9px]">
                {kg(tick)}
              </text>
            </g>
          ))}
          <text x={PAD.left} y={H - 4} className="fill-neutral-400 text-[9px]">
            {label(from)}
          </text>
          <text x={W - PAD.right} y={H - 4} textAnchor="end" className="fill-neutral-400 text-[9px]">
            {label(to)}
          </text>
          {showTarget && (
            <g>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(target!)} y2={y(target!)} strokeDasharray="4 4" className="stroke-accent-600" />
              <text x={W - PAD.right} y={y(target!) - 4} textAnchor="end" className="fill-accent-600 text-[9px] font-semibold">
                {t.progress.chartTarget(kg(target!))}
              </text>
            </g>
          )}
          {sel && <line x1={x(sel.w.date)} x2={x(sel.w.date)} y1={PAD.top} y2={H - PAD.bottom} className="stroke-neutral-300" />}
          {weights.map((w) => (
            <circle key={w.date} cx={x(w.date)} cy={y(w.weightKg)} r={3} className="fill-neutral-400 stroke-white" strokeWidth={1.5} />
          ))}
          <path d={line} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-accent-600" />
          {/* Hit targets wider than the marks: one invisible column per weigh-in. */}
          {weights.map((w, i) => (
            <rect
              key={w.date}
              x={x(w.date) - 8}
              y={0}
              width={16}
              height={H}
              fill="transparent"
              onPointerEnter={() => setActive(i)}
              onClick={() => setActive(i)}
            />
          ))}
        </svg>
        {sel && (
          <div className="pointer-events-none absolute top-0 right-0 rounded-md bg-white/95 px-2 py-1 text-xs shadow">
            <p className="font-medium">{label(sel.w.date)}</p>
            <p>{t.progress.tipWeighIn(kg(sel.w.weightKg))}</p>
            <p className="text-accent-700">{t.progress.tipAvg(kg(sel.a.value))}</p>
          </div>
        )}
      </div>
      <figcaption className="sr-only">{weights.map((w, i) => t.progress.chartPoint(label(w.date), kg(w.weightKg), kg(avg[i]!.value))).join('; ')}</figcaption>
    </figure>
  )
}
