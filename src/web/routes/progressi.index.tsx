import { intl } from '@/web/lib/i18n'
import { Link, createFileRoute } from '@tanstack/react-router'
import { Pager, PagerSkeleton, Screen } from '@/web/components/Pager'
import { WeightSection } from '@/web/components/WeightSection'
import { TodayWeight } from '@/web/components/TodayWeight'
import { Kicker, Metric, Ring } from '@/web/components/ui'
import { GOAL_LABELS } from '@/shared/energy'
import { MEASURE_LABELS, signed, progressQuery, useProgress, type MeasureKey, type ProgressSummary } from '@/web/lib/progress'
import { prefetch } from '@/web/lib/query'

export const Route = createFileRoute('/progressi/')({ loader: () => prefetch(progressQuery()), component: Progress })

const kg = (n: number) => n.toLocaleString(intl, { maximumFractionDigits: 1 })

// One screen, three cards side by side: goal, body (weight and measurements), consistency and strength.
function Progress() {
  const { data, isLoading } = useProgress()
  if (isLoading || !data)
    return (
      <Screen title="Andamento" action={<TodayWeight />}>
        <PagerSkeleton />
      </Screen>
    )

  return (
    <Screen title="Andamento" action={<TodayWeight />}>
      <Pager
        pages={[
          {
            key: 'goal',
            label: 'Obiettivo',
            content: (
              <div className="flex h-full flex-col gap-3 [@media(max-height:700px)]:gap-2">
                <Goal p={data} />
                <Link
                  to="/coach/chat"
                  className="mt-auto block rounded-full bg-accent-600 py-3.5 text-center text-sm font-bold tracking-wide text-white uppercase [@media(max-height:700px)]:py-3"
                >
                  Revisione con il coach →
                </Link>
              </div>
            ),
          },
          {
            key: 'body',
            label: 'Corpo',
            content: (
              <div className="space-y-3 rounded-3xl bg-neutral-50 p-4 [@media(max-height:700px)]:space-y-2 [@media(max-height:700px)]:p-3">
                <WeightSection target={data.weight.target} compact />
                <Measures p={data} />
              </div>
            ),
          },
          {
            key: 'consistency',
            label: 'Costanza',
            content: (
              <div className="space-y-5 [@media(max-height:700px)]:space-y-3">
                <Consistency p={data} />
                <Strength p={data} />
              </div>
            ),
          },
        ]}
      />
    </Screen>
  )
}

// Where you started, where you are, where you are heading.
function Goal({ p }: { p: ProgressSummary }) {
  const { start, current, target, trendKgPerWeek, expectedKgPerWeek, progressPct, weeksLeft } = p.weight
  if (!current)
    return (
      <div className="rounded-3xl bg-neutral-50 p-5 text-sm text-neutral-600">
        Registra il peso con <b className="text-neutral-800">+ Peso di oggi</b>, qui in alto, per vedere il tuo andamento.
      </div>
    )

  const onPace =
    trendKgPerWeek !== null && expectedKgPerWeek !== null
      ? Math.abs(trendKgPerWeek - expectedKgPerWeek) <= 0.2
        ? 'in linea con il piano'
        : (expectedKgPerWeek < 0 ? trendKgPerWeek > expectedKgPerWeek : trendKgPerWeek < expectedKgPerWeek)
          ? 'più lento del previsto'
          : 'più veloce del previsto'
      : null

  return (
    <div className="space-y-4 rounded-3xl bg-neutral-50 p-5 [@media(max-height:700px)]:space-y-3 [@media(max-height:700px)]:p-4">
      {p.goal && <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">Obiettivo · {GOAL_LABELS[p.goal]}</p>}
      <div className="flex items-center gap-5">
        <Ring value={(progressPct ?? 0) / 100} size={innerHeight < 700 ? 116 : 148}>
          {progressPct !== null ? (
            <>
              <p className="font-display text-5xl leading-none font-extrabold">{progressPct}%</p>
              <p className="mt-1 text-[10px] font-semibold tracking-wider text-neutral-500 uppercase">del percorso</p>
            </>
          ) : (
            <>
              <p className="font-display text-5xl leading-none font-extrabold">{kg(current.weightKg)}</p>
              <p className="mt-1 text-[10px] font-semibold tracking-wider text-neutral-500 uppercase">kg oggi</p>
            </>
          )}
        </Ring>
        <div className="space-y-3">
          <Metric value={kg(current.weightKg)} unit="kg" label="Adesso (media 7 gg)" />
          {target !== null ? (
            <Metric value={kg(target)} unit="kg" label="Obiettivo" tone="accent" />
          ) : (
            start && <Metric value={kg(start.kg)} unit="kg" label="Partenza" />
          )}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-2xl bg-neutral-100 p-3 [@media(max-height:700px)]:p-2.5">
          <p className="font-display text-2xl leading-none font-extrabold">{trendKgPerWeek === null ? '—' : `${signed(trendKgPerWeek, 2)} kg`}</p>
          <p className="mt-1 text-[11px] text-neutral-500">
            a settimana (ultime 4){expectedKgPerWeek !== null ? ` · previsto ${signed(expectedKgPerWeek, 2)}` : ''}
          </p>
        </div>
        <div className="rounded-2xl bg-neutral-100 p-3 [@media(max-height:700px)]:p-2.5">
          <p className="font-display text-2xl leading-none font-extrabold">
            {weeksLeft === 0 ? 'Arrivato' : weeksLeft ? `~${weeksLeft} sett.` : start ? `${signed(current.weightKg - start.kg)} kg` : '—'}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500">{weeksLeft ? "all'obiettivo, a questo ritmo" : start ? "dall'inizio" : ''}</p>
        </div>
      </div>
      {onPace && <p className="text-sm text-neutral-600">Andamento {onPace}.</p>}
      {trendKgPerWeek === null && <p className="text-xs text-neutral-500">Serve almeno una settimana di pesate per calcolare la tendenza.</p>}
      {target === null && (
        <Link to="/profilo/modifica" className="block text-sm font-semibold text-accent-700">
          Imposta un peso obiettivo →
        </Link>
      )}
    </div>
  )
}

// Latest value of each measurement and the change since the first one, as compact tiles.
function Measures({ p }: { p: ProgressSummary }) {
  const rows = (Object.keys(MEASURE_LABELS) as MeasureKey[]).flatMap((k) => (p.measures[k] ? [{ k, ...p.measures[k]! }] : []))
  return (
    <div className="space-y-2 border-t border-neutral-200 pt-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-semibold">Misure</h2>
        <Link to="/progressi/misure" className="text-sm font-semibold text-accent-700">
          {rows.length ? 'Storico →' : 'Aggiungi →'}
        </Link>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-neutral-600">Vita, fianchi, braccio… mostrano i cambiamenti del fisico meglio della bilancia.</p>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {rows.map((r) => (
            <div key={r.k} className="rounded-xl bg-neutral-100 px-2.5 py-2">
              <p className="font-display text-2xl leading-none font-extrabold">{kg(r.last ?? 0)}</p>
              <p className="mt-0.5 text-[10px] font-semibold tracking-wider text-neutral-500 uppercase">
                {MEASURE_LABELS[r.k].label} {MEASURE_LABELS[r.k].unit}
              </p>
              {r.change !== null && r.firstDate !== r.lastDate && <p className="text-[11px] text-accent-700">{signed(r.change)}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Consistency({ p }: { p: ProgressSummary }) {
  const c = p.consistency
  return (
    <div className="space-y-3">
      <Kicker>Costanza · ultime 4 settimane</Kicker>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-neutral-50 p-4 [@media(max-height:700px)]:p-3">
          <Metric value={c.loggedDays ? `${c.onTargetDays}/${c.loggedDays}` : '—'} label="Giorni in target" />
        </div>
        <div className="rounded-2xl bg-neutral-50 p-4 [@media(max-height:700px)]:p-3">
          <Metric value={`${c.sessions}${c.plannedSessions ? `/${c.plannedSessions}` : ''}`} label="Allenamenti fatti" />
        </div>
      </div>
    </div>
  )
}

function Strength({ p }: { p: ProgressSummary }) {
  if (!p.strength.length) return null
  return (
    <div className="space-y-3">
      <Kicker>Forza · massimale stimato</Kicker>
      <ul className="divide-y divide-neutral-200 rounded-2xl bg-neutral-50 px-4">
        {p.strength.slice(0, 4).map((s) => (
          <li key={s.exerciseId} className="flex items-baseline justify-between gap-3 py-3 [@media(max-height:700px)]:py-2">
            <span className="truncate text-sm">{s.name}</span>
            <span className="shrink-0 text-right">
              <b className="font-display text-2xl font-extrabold">{kg(s.e1rm)}</b> <span className="text-xs text-neutral-500">kg</span>
              {s.change !== null && <span className="ml-2 text-xs text-accent-700">{signed(s.change)} vs 2 mesi fa</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
