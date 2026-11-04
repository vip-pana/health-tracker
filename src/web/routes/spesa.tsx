import { Link, createFileRoute } from '@tanstack/react-router'
import { shareText } from '@/web/lib/share'
import { useEffect, useState } from 'react'
import { shopAmount } from '@/shared/shopping'
import { weekdayOf } from '@/shared/nutrition'
import { todayISO } from '@/web/lib/diary'
import { useActivePlan, useShopping, type ShoppingLine, type ShoppingList } from '@/web/lib/plans'
import { Button, Kicker, Loading, Segmented } from '@/web/components/ui'

export const Route = createFileRoute('/spesa')({
  component: ShoppingPage,
})

const ALL = [1, 2, 3, 4, 5, 6, 7]

function ShoppingPage() {
  const { data, isLoading } = useActivePlan()
  if (isLoading) return <Loading />
  if (!data)
    return (
      <section className="space-y-4">
        <Link to="/piano" className="text-sm font-semibold text-accent-700">
          ← Piano
        </Link>
        <h1>Spesa</h1>
        <p className="text-sm text-neutral-500">La lista della spesa nasce dal piano alimentare: quando ne hai uno attivo, la trovi qui.</p>
      </section>
    )
  return <Shopping planId={data.plan.id} />
}

function Shopping({ planId }: { planId: number }) {
  const today = weekdayOf(todayISO())
  const [range, setRange] = useState<'week' | 'rest'>('week')
  const days = range === 'week' ? ALL : ALL.filter((d) => d >= today)
  const list = useShopping(planId, days)
  const [checked, toggle, reset] = useChecked(planId)

  return (
    <section className="space-y-4">
      <Link to="/piano" className="text-sm font-semibold text-accent-700">
        ← Piano
      </Link>
      <h1>Spesa</h1>
      {today > 1 && (
        <Segmented
          value={range}
          options={[
            { value: 'week', label: 'Tutta la settimana' },
            { value: 'rest', label: 'Da oggi a domenica' },
          ]}
          onChange={setRange}
        />
      )}

      {list.isLoading ? (
        <Loading size="sm" />
      ) : list.error || !list.data ? (
        <p className="text-sm text-red-600">{list.error?.message ?? 'Errore'}</p>
      ) : list.data.meals === 0 ? (
        <p className="text-sm text-neutral-500">
          Il piano non ha pasti assegnati ai giorni.{' '}
          <Link to="/piano/settimana" className="font-semibold text-accent-700">
            Assegnali in Settimana
          </Link>
          .
        </p>
      ) : (
        <List data={list.data} checked={checked} toggle={toggle} reset={reset} />
      )}
    </section>
  )
}

function List({ data, checked, toggle, reset }: { data: ShoppingList; checked: Set<number>; toggle: (id: number) => void; reset: () => void }) {
  const aisles = data.aisles
  const count = aisles.reduce((n, a) => n + a.lines.length, 0)
  const done = aisles.reduce((n, a) => n + a.lines.filter((l) => checked.has(l.productId)).length, 0)

  return (
    <>
      <p className="text-sm text-neutral-500">
        {data.meals} pasti del piano · {count} prodotti. Quantità arrotondate per eccesso: spunta quello che hai già o che hai preso.
      </p>

      {aisles.map((aisle) => (
        <div key={aisle.name} className="space-y-1">
          <Kicker>{aisle.name}</Kicker>
          <ul className="divide-y divide-neutral-200 rounded-2xl bg-neutral-50 px-4">
            {aisle.lines.map((l) => (
              <Row key={l.productId} line={l} done={checked.has(l.productId)} onToggle={() => toggle(l.productId)} />
            ))}
          </ul>
        </div>
      ))}

      {count > 0 && (
        <div className="flex gap-2">
          <ShareButton aisles={aisles} checked={checked} />
          {done > 0 && (
            <Button variant="secondary" onClick={reset}>
              Azzera spunte
            </Button>
          )}
        </div>
      )}
    </>
  )
}

function Row({ line, done, onToggle }: { line: ShoppingLine; done: boolean; onToggle: () => void }) {
  return (
    <li>
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-3 py-3 text-left">
        <span
          aria-hidden
          className={
            done
              ? 'flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-600 text-sm font-bold text-white'
              : 'size-6 shrink-0 rounded-full ring-2 ring-neutral-300 ring-inset'
          }
        >
          {done && '✓'}
        </span>
        <span className={done ? 'min-w-0 flex-1 truncate font-medium text-neutral-400 line-through' : 'min-w-0 flex-1 truncate font-medium'}>{line.name}</span>
        <span className={done ? 'shrink-0 text-sm text-neutral-400 line-through' : 'shrink-0 text-sm font-semibold'}>{shopAmount(line.need, line)}</span>
      </button>
    </li>
  )
}

// The list as plain text, for a note or a message: share sheet where available, clipboard otherwise.
function ShareButton({ aisles, checked }: { aisles: ShoppingList['aisles']; checked: Set<number> }) {
  const [copied, setCopied] = useState(false)
  const text = aisles
    .map((a) => {
      const lines = a.lines.filter((l) => !checked.has(l.productId))
      return lines.length ? `${a.name.toUpperCase()}\n${lines.map((l) => `- ${l.name}: ${shopAmount(l.need, l)}`).join('\n')}` : ''
    })
    .filter(Boolean)
    .join('\n\n')

  const share = async () => {
    if ((await shareText('Lista della spesa', text)) !== 'copied') return
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <Button className="flex-1" disabled={!text} onClick={() => void share()}>
      {copied ? 'Copiata ✓' : 'Condividi lista'}
    </Button>
  )
}

// Ticked products, kept on this device per plan so the list survives closing the app mid-shop.
function useChecked(planId: number) {
  const key = `ht.spesa.${planId}`
  const [checked, setChecked] = useState<Set<number>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(key) ?? '[]') as number[])
    } catch {
      return new Set()
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify([...checked]))
    } catch {
      // Storage unavailable: ticks last for this visit only.
    }
  }, [key, checked])
  const toggle = (id: number) =>
    setChecked((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  return [checked, toggle, () => setChecked(new Set())] as const
}
