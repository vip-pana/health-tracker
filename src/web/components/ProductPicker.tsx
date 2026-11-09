import { useState } from 'react'
import { productForFood, useFoods, type Product } from '@/web/lib/products'
import { Input } from './ui'
import { t } from '@/web/lib/i18n'

// Search among everyday supermarket foods; hands back the product behind the tapped one.
export function ProductPicker({ onPick, placeholder = t.nutrition.picker.placeholder }: { onPick: (p: Product) => void; placeholder?: string }) {
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const { data } = useFoods(q.trim())
  const hits = q.trim() ? (data ?? []).slice(0, 8) : []

  const pick = async (id: string) => {
    setBusy(true)
    try {
      onPick(await productForFood(id))
      setQ('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-1">
      <Input type="search" placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)} />
      {q.trim() && (
        <ul className="divide-y divide-neutral-200 rounded-xl bg-neutral-100">
          {hits.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                disabled={busy}
                className="flex w-full items-baseline justify-between gap-3 px-3 py-2.5 text-left"
                onClick={() => void pick(f.id)}
              >
                <span className="min-w-0 truncate">{f.name}</span>
                <span className="shrink-0 text-xs text-neutral-500">
                  {f.kcal} kcal/100 {f.unit}
                </span>
              </button>
            </li>
          ))}
          {hits.length === 0 && <li className="px-3 py-2.5 text-sm text-neutral-500">{t.nutrition.picker.none}</li>}
        </ul>
      )}
    </div>
  )
}
