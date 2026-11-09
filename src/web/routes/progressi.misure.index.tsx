import { intl } from '@/web/lib/i18n'
import { Link, createFileRoute } from '@tanstack/react-router'
import { shortDate } from '@/web/components/WeekPicker'
import { Pager, PagerSkeleton, Screen } from '@/web/components/Pager'
import { MEASURE_LABELS, measurementsQuery, signed, useMeasurements, type MeasureKey, type Measurement } from '@/web/lib/progress'
import { prefetch } from '@/web/lib/query'

export const Route = createFileRoute('/progressi/misure/')({ loader: () => prefetch(measurementsQuery()), component: Measures })

const KEYS = Object.keys(MEASURE_LABELS) as MeasureKey[]
const fmt = (n: number) => n.toLocaleString(intl, { maximumFractionDigits: 1 })

// One screen: a card per measuring day, newest first, each with the change since the previous one.
function Measures() {
  const { data } = useMeasurements()
  const add = (
    <Link to="/progressi/misure/modifica" className="shrink-0 rounded-full bg-accent-600 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase">
      + Aggiungi
    </Link>
  )
  if (!data)
    return (
      <Screen title="Misure" action={add}>
        <PagerSkeleton tabs={0} />
      </Screen>
    )
  if (!data.length)
    return (
      <Screen title="Misure" action={add}>
        <p className="rounded-3xl bg-neutral-50 p-5 text-sm text-neutral-600">
          Ancora nessuna misura. Vita, fianchi, braccio… mostrano i cambiamenti del fisico meglio della bilancia.
        </p>
      </Screen>
    )
  const pages = data.map((r, i) => ({ key: r.date, label: shortDate(r.date), content: <Entry row={r} prev={data.slice(0, i)} first={data[0]!} /> })).reverse()
  return (
    <Screen title="Misure" action={add}>
      <Pager pages={pages} />
    </Screen>
  )
}

// One day's values: change vs the previous measurement of the same kind, and since the first.
function Entry({ row, prev, first }: { row: Measurement; prev: Measurement[]; first: Measurement }) {
  const last = (k: MeasureKey) => [...prev].reverse().find((r) => r[k] != null)?.[k] ?? null
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        {KEYS.filter((k) => row[k] != null).map((k) => {
          const before = last(k)
          const start = first[k]
          return (
            <div key={k} className="rounded-2xl bg-neutral-50 p-4 [@media(max-height:700px)]:p-3">
              <p className="font-display text-4xl leading-none font-extrabold">{fmt(row[k]!)}</p>
              <p className="mt-1 text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">
                {MEASURE_LABELS[k].label} {MEASURE_LABELS[k].unit}
              </p>
              {before !== null && <p className="text-xs text-accent-700">{signed(row[k]! - before)} dalla volta prima</p>}
              {start != null && first.date !== row.date && before !== start && (
                <p className="text-xs text-neutral-500">{signed(row[k]! - start)} dall'inizio</p>
              )}
            </div>
          )
        })}
      </div>
      {row.note && <p className="text-sm text-neutral-500">{row.note}</p>}
    </div>
  )
}
