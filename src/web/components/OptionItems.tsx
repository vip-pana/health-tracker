import type { PlanOption } from '@/web/lib/plans'
import { t } from '@/web/lib/i18n'

// A portion scaled up to recover a skipped meal, rounded to 5 g/ml so it can be weighed.
export function scaleQty(quantity: number, scale: number) {
  return scale === 1 ? quantity : Math.round((quantity * scale) / 5) * 5
}

// "2 uova · 120 g" when the quantity is a whole number of pieces, else "120 g".
function qtyText(item: PlanOption['items'][number], quantity: number) {
  const base = `${Math.round(quantity)} ${item.baseUnit}`
  if (!item.pieceSize) return base
  const pieces = quantity / item.pieceSize
  return Number.isInteger(pieces) ? `${pieces} ${item.pieceLabel || t.nutrition.pieceShort} · ${base}` : base
}

// The option's ingredients with how much of each to cook.
export function OptionItems({ items, scale = 1 }: { items: PlanOption['items']; scale?: number }) {
  if (!items.length) return <p className="text-xs text-neutral-400">{t.nutrition.meal.emptyOption}</p>
  return (
    <ul className="mt-1 space-y-0.5 text-xs">
      {items.map((i) => (
        <li key={i.id} className="flex justify-between gap-3">
          <span className="min-w-0 truncate text-neutral-500">{i.name}</span>
          <span className="shrink-0 font-semibold text-neutral-800 tabular-nums">{qtyText(i, scaleQty(i.quantity, scale))}</span>
        </li>
      ))}
    </ul>
  )
}
