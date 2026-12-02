import { Link, createFileRoute } from '@tanstack/react-router'
import { shareText } from '@/web/lib/share'
import { useEffect, useState, type FormEvent } from 'react'
import { shopAmount } from '@/shared/shopping'
import { weekdayOf } from '@/shared/nutrition'
import { todayISO } from '@/web/lib/diary'
import { useActivePlan, useShopping, type ShoppingLine, type ShoppingList } from '@/web/lib/plans'
import {
  useAddShoppingItem,
  useClearDoneShoppingItems,
  useDeleteShoppingItem,
  useShoppingItems,
  useToggleShoppingItem,
  type ShoppingItem,
} from '@/web/lib/shopping'
import { Button, Kicker, Loading, Segmented } from '@/web/components/ui'
import { intl, t } from '@/web/lib/i18n'

export const Route = createFileRoute('/spesa')({
  component: ShoppingPage,
})

const ALL = [1, 2, 3, 4, 5, 6, 7]

// Aisle names come from the server in Italian (server/coach/foods.ts): shown in the app's language when known.
const aisleName = (name: string) => (t.nutrition.shopping.aisles as Record<string, string | undefined>)[name] ?? name
const amount = (l: ShoppingLine) => shopAmount(l.need, l, intl)

function ShoppingPage() {
  const plan = useActivePlan()
  const items = useShoppingItems()
  if (plan.isLoading || items.isLoading) return <Loading />
  return <Shopping planId={plan.data?.plan.id ?? null} items={items.data ?? []} />
}

// The plan's needs by aisle, then the items added by hand: together, the whole shop.
function Shopping({ planId, items }: { planId: number | null; items: ShoppingItem[] }) {
  const today = weekdayOf(todayISO())
  const [range, setRange] = useState<'week' | 'rest'>('week')
  const days = range === 'week' ? ALL : ALL.filter((d) => d >= today)
  const list = useShopping(planId, days)
  const [checked, toggle, reset] = useChecked(planId ?? 0)
  const clearDone = useClearDoneShoppingItems()
  const aisles = list.data?.aisles ?? []
  const count = aisles.reduce((n, a) => n + a.lines.length, 0) + items.length
  const done = aisles.reduce((n, a) => n + a.lines.filter((l) => checked.has(l.productId)).length, 0) + items.filter((i) => i.done).length

  return (
    <section className="space-y-4">
      <Link {...(planId ? { to: '/piano/$planId', params: { planId: String(planId) } } : { to: '/piano' })} className="text-sm font-semibold text-accent-700">
        {t.nutrition.plan.back}
      </Link>
      <h1>{t.nutrition.shopping.title}</h1>
      {planId && today > 1 && (
        <Segmented
          value={range}
          options={[
            { value: 'week', label: t.nutrition.shopping.wholeWeek },
            { value: 'rest', label: t.nutrition.shopping.rest },
          ]}
          onChange={setRange}
        />
      )}

      {!planId ? (
        <p className="text-sm text-neutral-500">{t.nutrition.shopping.noPlan}</p>
      ) : list.isLoading ? (
        <Loading size="sm" />
      ) : list.error || !list.data ? (
        <p className="text-sm text-red-600">{list.error?.message ?? t.nutrition.error}</p>
      ) : list.data.meals === 0 ? (
        <p className="text-sm text-neutral-500">
          {t.nutrition.shopping.noMeals}{' '}
          <Link to="/piano/$planId" params={{ planId: String(planId) }} className="font-semibold text-accent-700">
            {t.nutrition.shopping.assign}
          </Link>
          .
        </p>
      ) : (
        <PlanList data={list.data} checked={checked} toggle={toggle} />
      )}

      <Extras items={items} />

      {count > 0 && (
        <div className="flex gap-2">
          <ShareButton aisles={aisles} checked={checked} items={items} />
          {done > 0 && (
            <Button
              variant="secondary"
              onClick={() => {
                reset()
                if (items.some((i) => i.done)) clearDone.mutate()
              }}
            >
              {t.nutrition.shopping.clear}
            </Button>
          )}
        </div>
      )}
    </section>
  )
}

function PlanList({ data, checked, toggle }: { data: ShoppingList; checked: Set<number>; toggle: (id: number) => void }) {
  const count = data.aisles.reduce((n, a) => n + a.lines.length, 0)
  return (
    <>
      <p className="text-sm text-neutral-500">{t.nutrition.shopping.summary(data.meals, count)}</p>
      {data.aisles.map((aisle) => (
        <div key={aisle.name} className="space-y-1">
          <Kicker>{aisleName(aisle.name)}</Kicker>
          <ul className="divide-y divide-neutral-200 rounded-2xl bg-neutral-50 px-4">
            {aisle.lines.map((l) => (
              <Row key={l.productId} name={l.name} amount={amount(l)} done={checked.has(l.productId)} onToggle={() => toggle(l.productId)} />
            ))}
          </ul>
        </div>
      ))}
    </>
  )
}

// Items added by hand: tick, remove, and a field at the bottom to add one more.
function Extras({ items }: { items: ShoppingItem[] }) {
  const add = useAddShoppingItem()
  const toggle = useToggleShoppingItem()
  const remove = useDeleteShoppingItem()
  const [name, setName] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const value = name.trim()
    if (!value) return
    add.mutate(value)
    setName('')
  }
  return (
    <div className="space-y-1">
      <Kicker>{t.nutrition.shopping.extras}</Kicker>
      {items.length === 0 && <p className="pb-1 text-sm text-neutral-500">{t.nutrition.shopping.extrasHint}</p>}
      <ul className="divide-y divide-neutral-200 rounded-2xl bg-neutral-50 px-4">
        {items.map((i) => (
          <Row
            key={i.id}
            name={i.name}
            done={i.done}
            onToggle={() => i.id > 0 && toggle.mutate({ itemId: i.id, done: !i.done })}
            onRemove={() => i.id > 0 && remove.mutate(i.id)}
          />
        ))}
        <li>
          <form onSubmit={submit} className="flex items-center gap-3 py-2">
            <span aria-hidden className="flex size-6 shrink-0 items-center justify-center text-xl leading-none font-bold text-accent-600">
              +
            </span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              enterKeyHint="done"
              placeholder={t.nutrition.shopping.addPlaceholder}
              aria-label={t.nutrition.shopping.addPlaceholder}
              className="min-w-0 flex-1 bg-transparent py-1 font-medium outline-none placeholder:text-neutral-400"
            />
            {name.trim() && (
              <button type="submit" className="shrink-0 rounded-full bg-accent-600 px-3 py-1 text-xs font-bold text-white uppercase">
                {t.nutrition.shopping.add}
              </button>
            )}
          </form>
        </li>
      </ul>
    </div>
  )
}

function Row({ name, amount, done, onToggle, onRemove }: { name: string; amount?: string; done: boolean; onToggle: () => void; onRemove?: () => void }) {
  return (
    <li className="flex items-center gap-2">
      <button type="button" onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-3 py-3 text-left">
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
        <span className={done ? 'min-w-0 flex-1 truncate font-medium text-neutral-400 line-through' : 'min-w-0 flex-1 truncate font-medium'}>{name}</span>
        {amount && <span className={done ? 'shrink-0 text-sm text-neutral-400 line-through' : 'shrink-0 text-sm font-semibold'}>{amount}</span>}
      </button>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={t.nutrition.shopping.remove(name)} className="-mr-2 shrink-0 p-2 text-neutral-400">
          ✕
        </button>
      )}
    </li>
  )
}

// The list as plain text, for a note or a message: share sheet where available, clipboard otherwise.
function ShareButton({ aisles, checked, items }: { aisles: ShoppingList['aisles']; checked: Set<number>; items: ShoppingItem[] }) {
  const [copied, setCopied] = useState(false)
  const extras = items.filter((i) => !i.done)
  const text = [
    ...aisles.map((a) => {
      const lines = a.lines.filter((l) => !checked.has(l.productId))
      return lines.length ? `${aisleName(a.name).toUpperCase()}\n${lines.map((l) => `- ${l.name}: ${amount(l)}`).join('\n')}` : ''
    }),
    extras.length ? `${t.nutrition.shopping.extras.toUpperCase()}\n${extras.map((i) => `- ${i.name}`).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')

  const share = async () => {
    if ((await shareText(t.nutrition.plan.shoppingList, text)) !== 'copied') return
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <Button className="flex-1" disabled={!text} onClick={() => void share()}>
      {copied ? t.nutrition.shopping.copied : t.nutrition.shopping.share}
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
