import { useState } from 'react'
import { parseDecimal } from '@/web/lib/num'
import { unitsFor, type Measured, type QtyUnit } from '@/web/lib/units'
import { Input, Segmented } from './ui'
import { locale, t } from '@/web/lib/i18n'

// Number + unit picker (conf. / pieces / g|ml). Reports the quantity in the product's base unit.
export function QuantityInput({
  product,
  initial,
  onChange,
  autoFocus,
  compact,
}: {
  product: Measured
  initial?: { amount: number; unit: QtyUnit['key'] }
  onChange: (base: number | null) => void
  autoFocus?: boolean
  // One short row (small field + unit chips) for lists of items.
  compact?: boolean
}) {
  const units = unitsFor(product)
  const [unitKey, setUnitKey] = useState(initial?.unit ?? units[0].key)
  const [text, setText] = useState(initial ? String(initial.amount) : '')
  const unit = units.find((u) => u.key === unitKey) ?? units[0]

  const emit = (t: string, u: QtyUnit) => {
    const n = parseDecimal(t)
    onChange(n === null ? null : Math.round(n * u.size * 10) / 10)
  }

  // Switching unit keeps the amount and rewrites it in the new unit (180 g → 1 mela), never
  // reinterprets the number (180 g → 180 mele).
  const pick = (k: QtyUnit['key']) => {
    const next = units.find((u) => u.key === k)!
    setUnitKey(k)
    const n = parseDecimal(text)
    // Written back with the decimal separator of the app's language (parseDecimal reads both).
    if (n !== null) {
      const v = String(Math.round(((n * unit.size) / next.size) * 100) / 100)
      setText(locale === 'it' ? v.replace('.', ',') : v)
    }
  }

  if (compact)
    return (
      <div className="flex shrink-0 items-center gap-1.5">
        <Input
          inputMode="decimal"
          aria-label={t.nutrition.quantity}
          className="w-[4.5rem]! px-2.5! py-1.5! text-right"
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => {
            setText(e.target.value)
            emit(e.target.value, unit)
          }}
        />
        {units.length > 1 ? (
          <div className="flex rounded-full bg-neutral-100 p-0.5 text-xs">
            {units.map((u) => (
              <button
                key={u.key}
                type="button"
                onClick={() => pick(u.key)}
                className={
                  u.key === unit.key
                    ? 'rounded-full bg-neutral-900 px-2 py-1 font-semibold text-neutral-50'
                    : 'rounded-full px-2 py-1 font-semibold text-neutral-500'
                }
              >
                {u.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-sm text-neutral-500">{unit.label}</span>
        )}
      </div>
    )

  return (
    <div className="space-y-2">
      <Input
        inputMode="decimal"
        value={text}
        autoFocus={autoFocus}
        onChange={(e) => {
          setText(e.target.value)
          emit(e.target.value, unit)
        }}
      />
      {units.length > 1 && (
        <Segmented
          value={unit.key}
          options={units.map((u) => ({ value: u.key, label: u.key === 'base' ? u.label : `${u.label} (${u.size} ${product.baseUnit})` }))}
          onChange={pick}
        />
      )}
    </div>
  )
}
