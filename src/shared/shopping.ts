// Shopping list from a plan's weekly schedule: everything the scheduled meals need.

export type ShopProduct = {
  productId: number
  name: string
  baseUnit: 'g' | 'ml'
  pieceLabel: string | null
  pieceSize: number | null
}

export type ShopLine = ShopProduct & {
  aisle: string
  // In base units, for the chosen days.
  need: number
}

type Option = { id: number; items: (ShopProduct & { quantity: number })[] }
type Cell = { weekday: number; mealOptionId: number }

export function shoppingList(options: Option[], schedule: Cell[], weekdays: number[], aisleOf: (name: string) => string): ShopLine[] {
  const byId = new Map(options.map((o) => [o.id, o]))
  const days = new Set(weekdays)
  const need = new Map<number, ShopProduct & { need: number }>()
  for (const cell of schedule) {
    if (!days.has(cell.weekday)) continue
    for (const { quantity, productId, name, baseUnit, pieceLabel, pieceSize } of byId.get(cell.mealOptionId)?.items ?? []) {
      const p = { productId, name, baseUnit, pieceLabel, pieceSize }
      const line = need.get(p.productId) ?? { ...p, need: 0 }
      line.need += quantity
      need.set(p.productId, line)
    }
  }
  return [...need.values()].map((l) => ({ ...l, aisle: aisleOf(l.name) })).sort((a, b) => a.name.localeCompare(b.name, 'it'))
}

// Kilos and litres with up to two decimals, in the reader's format ('it-IT' → "1,25 kg").
const formats = new Map<string, Intl.NumberFormat>()
const kilos = (n: number, tag: string) => {
  const f = formats.get(tag) ?? new Intl.NumberFormat(tag, { maximumFractionDigits: 2 })
  formats.set(tag, f)
  return f.format(n)
}

// Foods bought by the piece, with their plural. Others (bread slices, spoonfuls, scoops) are
// bought by weight.
const PIECES: Record<string, string> = {
  albicocca: 'albicocche',
  arancia: 'arance',
  banana: 'banane',
  caco: 'cachi',
  kiwi: 'kiwi',
  mandarino: 'mandarini',
  mela: 'mele',
  mozzarella: 'mozzarelle',
  pera: 'pere',
  pesca: 'pesche',
  piadina: 'piadine',
  uovo: 'uova',
  vasetto: 'vasetti',
  wrap: 'wrap',
}

// What to ask for at the counter: whole pieces when the food is bought that way ("6 uova"),
// otherwise grams/ml rounded up (10 g under 200, then 50 g), kilos/litres from 1000. `tag` is the
// Intl tag of the reader's language (the piece names are still the Italian reference data).
export function shopAmount(q: number, p: Pick<ShopProduct, 'baseUnit' | 'pieceLabel' | 'pieceSize'>, tag = 'it-IT') {
  if (q <= 0) return '—'
  if (p.pieceSize && p.pieceLabel && PIECES[p.pieceLabel]) {
    const n = Math.max(1, Math.ceil(q / p.pieceSize - 0.1))
    return `${n} ${n === 1 ? p.pieceLabel : PIECES[p.pieceLabel]}`
  }
  const step = q < 200 ? 10 : 50
  const r = Math.ceil(q / step) * step
  if (r >= 1000) return `${kilos(r / 1000, tag)} ${p.baseUnit === 'g' ? 'kg' : 'l'}`
  return `${r} ${p.baseUnit}`
}
