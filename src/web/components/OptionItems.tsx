import { Fragment } from 'react'
import type { PlanOption } from '@/web/lib/plans'
import { t } from '@/web/lib/i18n'

// A portion scaled up to recover a skipped meal, rounded to 5 g/ml so it can be weighed.
export function scaleQty(quantity: number, scale: number) {
  return scale === 1 ? quantity : Math.round((quantity * scale) / 5) * 5
}

// "2 uova · 120 g" when the quantity is a whole number of pieces, else "120 g".
function optionQty(item: PlanOption['items'][number], quantity: number) {
  const base = `${Math.round(quantity)} ${item.baseUnit}`
  if (!item.pieceSize) return base
  const pieces = quantity / item.pieceSize
  return Number.isInteger(pieces) ? `${pieces} ${item.pieceLabel || t.nutrition.pieceShort} · ${base}` : base
}

// The foods of an option on lines that wrap ("Salmone 150 g · Insalata mista 120 g · …"): all of them readable.
// `oneLine`: a single line cut with "…" (compact lists; the full quantities show when the option opens).
export function FoodsLine({ items, scale = 1, oneLine }: { items: PlanOption['items']; scale?: number; oneLine?: boolean }) {
  if (!items.length) return <span className="block text-xs text-neutral-400">{t.nutrition.meal.emptyOption}</span>
  return (
    // A span, not a p: it also sits inside buttons. The separators are outside the unbreakable parts, so the line wraps there.
    <span className={`block text-xs leading-snug text-neutral-500 ${oneLine ? 'truncate' : ''}`}>
      {items.map((i, n) => (
        <Fragment key={i.id}>
          {n > 0 && ' · '}
          <span className="whitespace-nowrap">
            {i.name} <b className="font-semibold text-neutral-700">{optionQty(i, scaleQty(i.quantity, scale))}</b>
          </span>
        </Fragment>
      ))}
    </span>
  )
}
