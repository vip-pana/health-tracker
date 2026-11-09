import { t } from '@/web/lib/i18n'
import { effortText } from '@/web/lib/training'

// Session effort as a 10-step bar plus its meaning ("6 · Impegnativa — Respiro affannoso…").
export function Effort({ rpe, size = 'md' }: { rpe: number | null | undefined; size?: 'sm' | 'md' }) {
  const e = effortText(rpe)
  if (!e) return <p className="text-xs text-neutral-500">{size === 'sm' ? t.training.effort.none : t.training.effort.noneHint}</p>
  // From calm to hard: accent up to 6, then amber, then red at the limit.
  const fill = e.value >= 9 ? 'bg-red-600' : e.value >= 7 ? 'bg-amber-500' : 'bg-accent-600'
  const ink = e.value >= 9 ? 'text-red-600' : e.value >= 7 ? 'text-amber-500' : 'text-accent-600'
  return (
    <div className={size === 'sm' ? 'space-y-1' : 'space-y-1.5'}>
      <p className="flex items-baseline gap-2">
        <span className={`font-display leading-none font-extrabold italic tabular-nums ${ink} ${size === 'sm' ? 'text-xl' : 'text-4xl'}`}>{e.value}</span>
        <span className={`font-display leading-none font-extrabold uppercase ${size === 'sm' ? 'text-base' : 'text-2xl'}`}>{e.label}</span>
      </p>
      <div className="flex gap-0.5" aria-hidden>
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} className={`flex-1 rounded-full ${size === 'sm' ? 'h-1' : 'h-1.5'} ${i < e.value ? fill : 'bg-neutral-200'}`} />
        ))}
      </div>
      {size === 'md' && <p className="text-xs text-neutral-500">{e.hint}</p>}
    </div>
  )
}
