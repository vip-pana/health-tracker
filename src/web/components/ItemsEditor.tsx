import { macrosFor, type Macros as MacroValues } from '@/shared/nutrition'
import type { Product } from '@/web/lib/products'
import type { Measured } from '@/web/lib/units'
import { ProductPicker } from './ProductPicker'
import { QuantityInput } from './QuantityInput'
import { t } from '@/web/lib/i18n'

export type ItemRow = Measured & { key: number; productId: number; name: string; quantity: number | null; per100: MacroValues }

let nextKey = 0

export const rowFromProduct = (p: Product, quantity: number | null = p.pieceSize ?? 100): ItemRow => ({
  key: nextKey++,
  productId: p.id,
  name: p.name,
  baseUnit: p.baseUnit,
  packageSize: p.packageSize,
  pieceLabel: p.pieceLabel,
  pieceSize: p.pieceSize,
  per100: { kcal: p.kcal, protein: p.protein, carbs: p.carbs, fat: p.fat },
  quantity,
})

export const rowsFromItems = (items: Omit<ItemRow, 'key'>[]): ItemRow[] => items.map((i) => ({ ...i, key: nextKey++ }))

export const rowMacros = (r: ItemRow) => macrosFor(r.per100, r.quantity ?? 0)

export const rowsValid = (rows: ItemRow[]) => rows.length > 0 && rows.every((r) => r.quantity && r.quantity > 0)

// Editable list of products with quantities, plus a catalog search to add more.
export function ItemsEditor({ rows, onChange }: { rows: ItemRow[]; onChange: (rows: ItemRow[]) => void }) {
  return (
    <div className="space-y-2">
      <ul className="divide-y divide-neutral-200 rounded-2xl bg-neutral-50 px-3">
        {rows.map((r) => (
          <li key={r.key} className="space-y-1.5 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 truncate text-sm font-medium">{r.name}</p>
              <button
                type="button"
                aria-label={t.nutrition.removeItem(r.name)}
                className="-mr-1 shrink-0 px-1 text-sm text-red-600"
                onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
              >
                ✕
              </button>
            </div>
            {/* Quantity first, the item's kcal at the end: full macros are in the meal total above. */}
            <div className="flex items-center justify-between gap-3">
              <QuantityInput
                compact
                product={r}
                initial={r.quantity ? { amount: r.quantity, unit: 'base' } : undefined}
                onChange={(q) => onChange(rows.map((x) => (x.key === r.key ? { ...x, quantity: q } : x)))}
              />
              <span className="shrink-0 text-xs font-semibold text-neutral-800">{Math.round(rowMacros(r).kcal)} kcal</span>
            </div>
          </li>
        ))}
      </ul>
      <ProductPicker onPick={(p) => onChange([...rows, rowFromProduct(p)])} />
    </div>
  )
}
