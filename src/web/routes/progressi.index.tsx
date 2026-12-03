import { intl, t } from '@/web/lib/i18n'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { Screen } from '@/web/components/Pager'
import { Sheet } from '@/web/components/Sheet'
import { WeightSection } from '@/web/components/WeightSection'
import { TodayWeight } from '@/web/components/TodayWeight'
import { shortDate } from '@/web/components/WeekPicker'
import { Ring, Skeleton, SkeletonGroup } from '@/web/components/ui'
import { MEASURE_LABELS, signed, progressQuery, useMeasurements, useProgress, type MeasureKey, type ProgressSummary } from '@/web/lib/progress'
import { useProfile } from '@/web/lib/profile'
import { todayISO } from '@/web/lib/diary'
import { useWeights } from '@/web/lib/history'
import { addDays } from '@/shared/nutrition'
import { movingAverage } from '@/shared/stats'
import { prefetch } from '@/web/lib/query'

export const Route = createFileRoute('/progressi/')({ loader: () => prefetch(progressQuery()), component: Progress })

const A = t.progress.andamento
const kg = (n: number) => n.toLocaleString(intl, { maximumFractionDigits: 1 })
// Weekly paces are small (0.02 kg): two decimals.
const kg2 = (n: number) => n.toLocaleString(intl, { maximumFractionDigits: 2 })
const KEYS = Object.keys(MEASURE_LABELS) as MeasureKey[]

type Topic = 'goal' | 'measures' | 'burn' | 'consistency'

/*
  One screen: the weight card (7-day average, chart, period) and four tiles below it — goal, measurements,
  real burn, consistency. A tile opens a sheet that says it in one big sentence (the number in amber when
  something needs attention), explains it and shows it.
*/
function Progress() {
  const { data } = useProgress()
  const [open, setOpen] = useState<Topic | null>(null)
  if (!data)
    return (
      <Screen title={t.progress.title} action={<TodayWeight />}>
        <SkeletonGroup className="flex min-h-0 flex-1 flex-col gap-2">
          <Skeleton className="h-56 shrink-0 rounded-3xl short:h-44" />
          <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="rounded-3xl" />
            ))}
          </div>
        </SkeletonGroup>
      </Screen>
    )

  return (
    <Screen title={t.progress.title} action={<TodayWeight />}>
      <WeightSection target={data.weight.target} current={data.weight.current?.weightKg ?? null} start={data.weight.start} />
      <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-2">
        <GoalTile p={data} onOpen={() => setOpen('goal')} />
        <MeasuresTile p={data} onOpen={() => setOpen('measures')} />
        <BurnTile p={data} onOpen={() => setOpen('burn')} />
        <ConsistencyTile p={data} onOpen={() => setOpen('consistency')} />
      </div>
      {open === 'goal' && (
        <Sheet title={A.goalTitle} onClose={() => setOpen(null)}>
          <GoalSheet p={data} />
        </Sheet>
      )}
      {open === 'measures' && (
        <Sheet title={A.measuresTitle} onClose={() => setOpen(null)}>
          <MeasuresSheet p={data} />
        </Sheet>
      )}
      {open === 'burn' && (
        <Sheet title={A.burnTitle} onClose={() => setOpen(null)}>
          <BurnSheet p={data} />
        </Sheet>
      )}
      {open === 'consistency' && (
        <Sheet title={A.consistencyTitle} onClose={() => setOpen(null)}>
          <ConsistencySheet p={data} />
        </Sheet>
      )}
    </Screen>
  )
}

// ---------- Tiles ----------

function Tile({ label, onOpen, children }: { label: string; onOpen: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="relative flex min-h-0 flex-col items-start gap-1.5 overflow-hidden rounded-3xl bg-neutral-50 p-3.5 text-left transition active:scale-[0.98] short:gap-1 short:p-3"
    >
      <span className="absolute top-3 right-3.5 text-neutral-400" aria-hidden>
        ›
      </span>
      <span className="pr-4 text-[10px] font-bold tracking-wider text-neutral-500 uppercase">{label}</span>
      {children}
    </button>
  )
}

const TileNumber = ({ children, unit }: { children: ReactNode; unit?: string }) => (
  <span className="font-display text-3xl leading-none font-extrabold short:text-2xl">
    {children}
    {unit && <span className="ml-1 text-sm font-bold text-neutral-500">{unit}</span>}
  </span>
)
const TileNote = ({ children, tone }: { children: ReactNode; tone?: 'good' | 'warn' }) => (
  <span
    className={`text-xs leading-snug ${tone === 'good' ? 'font-semibold text-accent-700' : tone === 'warn' ? 'font-semibold text-amber-600' : 'text-neutral-500'}`}
  >
    {children}
  </span>
)

type Pace = 'onPlan' | 'slower' | 'faster'
// Measured pace against the planned one (within 0.2 kg/week = on plan).
function paceOf({ trendKgPerWeek: trend, expectedKgPerWeek: expected }: ProgressSummary['weight']): Pace | null {
  if (trend === null || expected === null) return null
  if (Math.abs(trend - expected) <= 0.2) return 'onPlan'
  return (expected < 0 ? trend > expected : trend < expected) ? 'slower' : 'faster'
}

function GoalTile({ p, onOpen }: { p: ProgressSummary; onOpen: () => void }) {
  const w = p.weight
  const pace = paceOf(w)
  return (
    <Tile label={w.target !== null ? A.goalTile(kg(w.target)) : A.goalTileNone} onOpen={onOpen}>
      {!w.current ? (
        <TileNote>{A.weighFirst}</TileNote>
      ) : (
        <span className="flex items-center gap-2.5">
          {w.progressPct !== null && (
            <Ring value={w.progressPct / 100} size={48}>
              <span className="text-[11px] font-bold">{w.progressPct}%</span>
            </Ring>
          )}
          <span className="flex flex-col gap-0.5">
            {pace && <TileNote tone={pace === 'slower' ? 'warn' : 'good'}>{A[pace]}</TileNote>}
            <TileNote>{w.trendKgPerWeek !== null ? A.perWeekShort(signed(w.trendKgPerWeek, 2)) : A.needWeekShort}</TileNote>
          </span>
        </span>
      )}
    </Tile>
  )
}

// The measurement that changed the most since the first time (the one worth showing first).
function topMeasure(p: ProgressSummary) {
  const rows = KEYS.flatMap((k) => {
    const m = p.measures[k]
    return m && m.last !== null ? [{ k, ...m, moved: m.change !== null && m.firstDate !== m.lastDate ? Math.abs(m.change) : -1 }] : []
  })
  return rows.sort((a, b) => b.moved - a.moved)[0] ?? null
}

function MeasuresTile({ p, onOpen }: { p: ProgressSummary; onOpen: () => void }) {
  const top = topMeasure(p)
  const label = top ? MEASURE_LABELS[top.k] : null
  return (
    <Tile label={label ? A.measuresTile(label.label) : A.measuresTileNone} onOpen={onOpen}>
      {top && label ? (
        <>
          <TileNumber unit={label.unit}>{kg(top.last!)}</TileNumber>
          {top.moved >= 0 && <TileNote tone="good">{A.fromStart(signed(top.change!))}</TileNote>}
        </>
      ) : (
        <TileNote>{A.addMeasures}</TileNote>
      )}
    </Tile>
  )
}

function BurnTile({ p, onOpen }: { p: ProgressSummary; onOpen: () => void }) {
  const e = p.expenditure
  return (
    <Tile label={A.burnTile} onOpen={onOpen}>
      {e.ready ? (
        <>
          <TileNumber>{e.kcal}</TileNumber>
          <TileNote>{e.formula !== null ? A.burnTileSub(e.formula) : 'kcal'}</TileNote>
        </>
      ) : (
        <>
          <TileNumber>—</TileNumber>
          <TileNote>{A.burnTileWaiting}</TileNote>
        </>
      )}
    </Tile>
  )
}

function ConsistencyTile({ p, onOpen }: { p: ProgressSummary; onOpen: () => void }) {
  const c = p.consistency
  return (
    <Tile label={A.consistencyTile} onOpen={onOpen}>
      <TileNumber>{c.loggedDays ? `${c.onTargetDays}/${c.loggedDays}` : '—'}</TileNumber>
      <TileNote>{A.consistencyTileSub(`${c.sessions}${c.plannedSessions ? `/${c.plannedSessions}` : ''}`)}</TileNote>
    </Tile>
  )
}

// ---------- Sheets: one sentence, the explanation, the picture, the action ----------

function Insight({
  kicker,
  sentence,
  tone,
  explain,
  children,
}: {
  kicker: string
  sentence: readonly [string, string, string]
  tone: 'good' | 'warn'
  explain: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="space-y-3 pb-1">
      <p className="text-[11px] font-extrabold tracking-wider text-accent-600 uppercase">{kicker}</p>
      <p className="font-display text-[1.9rem] leading-[1.02] font-extrabold text-neutral-900 uppercase">
        {sentence[0]}
        <span className={tone === 'warn' ? 'text-amber-600' : 'text-accent-600'}>{sentence[1]}</span>
        {sentence[2]}
      </p>
      <p className="text-sm leading-snug text-neutral-500">{explain}</p>
      {children}
    </div>
  )
}

const SmallStat = ({ value, label, tone }: { value: ReactNode; label: string; tone?: 'warn' }) => (
  <div className="rounded-2xl bg-neutral-100 p-3">
    <p className={`font-display text-2xl leading-none font-extrabold ${tone === 'warn' ? 'text-amber-600' : ''}`}>{value}</p>
    <p className="mt-1 text-[10px] font-bold tracking-wider text-neutral-500 uppercase">{label}</p>
  </div>
)

const action = 'block rounded-full py-3.5 text-center text-sm font-bold tracking-wide uppercase'

function GoalSheet({ p }: { p: ProgressSummary }) {
  const w = p.weight
  const pace = paceOf(w)
  const paceText = pace === 'onPlan' ? A.paceOnPlan : pace === 'slower' ? A.paceSlower : pace === 'faster' ? A.paceFaster : ''
  const trend = w.trendKgPerWeek
  const sentence =
    trend === null
      ? A.goalNoTrend
      : Math.abs(trend) < 0.01
        ? A.goalSteady(paceText)
        : trend < 0
          ? A.goalLosing(kg2(Math.abs(trend)), paceText)
          : A.goalGaining(kg2(trend), paceText)
  const explain =
    trend === null
      ? A.goalNeedWeek
      : `${w.expectedKgPerWeek !== null ? A.goalExpected(signed(w.expectedKgPerWeek, 2)) : ''}${w.progressPct !== null ? A.goalDone(w.progressPct) : ''}${
          w.weeksLeft === 0 ? A.goalArrived : w.weeksLeft ? A.goalWeeks(w.weeksLeft) : ''
        }`
  return (
    <Insight
      kicker={`${p.goal ? `${t.labels.goals[p.goal]} · ` : ''}${A.last4}`}
      sentence={sentence}
      tone={pace === 'slower' ? 'warn' : 'good'}
      explain={explain}
    >
      {w.current && <GoalChart expected={w.expectedKgPerWeek} target={w.target} />}
      {trend !== null && w.expectedKgPerWeek !== null && (
        <div className="grid grid-cols-2 gap-2">
          <SmallStat value={signed(trend, 2)} label={A.goalReal} tone={pace === 'slower' ? 'warn' : undefined} />
          <SmallStat value={signed(w.expectedKgPerWeek, 2)} label={A.goalPlanned} />
        </div>
      )}
      {w.target === null && (
        <Link to="/profilo/modifica" className="block text-sm font-semibold text-accent-700">
          {t.progress.setTarget}
        </Link>
      )}
      <Link to="/coach/chat" className={`${action} bg-accent-600 text-white`}>
        {t.progress.coachReview}
      </Link>
    </Insight>
  )
}

/*
  The last 4 weeks (the window of the trend): your 7-day average against the line the plan expected from
  the same starting point, so "slower than expected" is something you see. The goal shows when it is close.
*/
function GoalChart({ expected, target }: { expected: number | null; target: number | null }) {
  const to = todayISO()
  const from = addDays(to, -28)
  const { data } = useWeights(addDays(from, -6), to)
  const all = data ?? []
  const avg = movingAverage(all.map((w) => ({ date: w.date, value: w.weightKg }))).filter((p) => p.date >= from)
  const dots = all.filter((w) => w.date >= from)
  if (avg.length < 2) return null
  const W = 320
  const H = 150
  const PAD = { top: 10, right: 8, bottom: 18, left: 30 }
  const day = (date: string) => Date.parse(`${date}T12:00:00Z`) / 86_400_000
  const x0 = day(avg[0]!.date)
  const span = Math.max(1, day(to) - x0)
  const plan = expected === null ? null : { a: avg[0]!.value, b: avg[0]!.value + (expected / 7) * span }
  const showTarget = target !== null && Math.abs(target - avg.at(-1)!.value) <= 3
  const values = [...dots.map((d) => d.weightKg), ...avg.map((p) => p.value), ...(plan ? [plan.a, plan.b] : []), ...(showTarget ? [target!] : [])]
  const lo = Math.floor(Math.min(...values) - 0.3)
  const hi = Math.ceil(Math.max(...values) + 0.3)
  const x = (date: string) => PAD.left + ((day(date) - x0) / span) * (W - PAD.left - PAD.right)
  const y = (v: number) => PAD.top + ((hi - v) / (hi - lo)) * (H - PAD.top - PAD.bottom)
  const line = avg.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join('')
  return (
    <figure className="space-y-1.5">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-neutral-500">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded bg-accent-600" /> {A.chartReal}
        </span>
        {plan && (
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-4 border-t-2 border-dashed border-neutral-500" /> {A.chartPlanned}
          </span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={A.chartLabel}>
        {[lo, (lo + hi) / 2, hi].map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} className="stroke-neutral-200" />
            <text x={PAD.left - 4} y={y(v) + 3} textAnchor="end" className="fill-neutral-400 text-[9px]">
              {kg(v)}
            </text>
          </g>
        ))}
        <text x={PAD.left} y={H - 4} className="fill-neutral-400 text-[9px]">
          {shortDate(avg[0]!.date)}
        </text>
        <text x={W - PAD.right} y={H - 4} textAnchor="end" className="fill-neutral-400 text-[9px]">
          {shortDate(to)}
        </text>
        {showTarget && (
          <g>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(target!)} y2={y(target!)} strokeDasharray="2 4" className="stroke-accent-600" />
            <text x={W - PAD.right} y={y(target!) - 4} textAnchor="end" className="fill-accent-600 text-[9px] font-semibold">
              {t.progress.chartTarget(kg(target!))}
            </text>
          </g>
        )}
        {plan && <line x1={x(avg[0]!.date)} x2={x(to)} y1={y(plan.a)} y2={y(plan.b)} strokeWidth={1.5} strokeDasharray="5 4" className="stroke-neutral-500" />}
        {dots.map((d) => (
          <circle key={d.date} cx={x(d.date)} cy={y(d.weightKg)} r={2.5} className="fill-neutral-400" />
        ))}
        <path d={line} fill="none" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" className="stroke-accent-600" />
      </svg>
    </figure>
  )
}

// A measurement over time: the line and the area under it, no axes (the sentence says the numbers).
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null
  const W = 300
  const H = 90
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const span = hi - lo || 1
  const pts = values.map((v, i) => [(i / (values.length - 1)) * W, 6 + ((hi - v) / span) * (H - 12)] as const)
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-24 w-full" preserveAspectRatio="none" aria-hidden>
      <path d={`${line}L${W},${H}L0,${H}Z`} className="fill-accent-600/15" />
      <path
        d={line}
        fill="none"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        className="stroke-accent-600"
      />
    </svg>
  )
}

function MeasuresSheet({ p }: { p: ProgressSummary }) {
  const top = topMeasure(p)
  const { data: rows } = useMeasurements()
  const links = (
    <div className="grid grid-cols-2 gap-2">
      {top && (
        <Link to="/progressi/misure" className={`${action} bg-neutral-100 text-neutral-900`}>
          {A.allMeasures}
        </Link>
      )}
      <Link to="/progressi/misure/modifica" className={`${action} bg-accent-600 text-white ${top ? '' : 'col-span-2'}`}>
        {A.newMeasures}
      </Link>
    </div>
  )
  if (!top)
    return (
      <Insight kicker={A.measuresTitle} sentence={A.measuresNone} tone="good" explain={A.measuresExplain}>
        {links}
      </Insight>
    )
  const label = MEASURE_LABELS[top.k]
  const series = (rows ?? []).flatMap((r) => (r[top.k] != null ? [{ date: r.date, v: r[top.k]! }] : []))
  const others = KEYS.filter((k) => k !== top.k && p.measures[k]?.last != null)
  return (
    <Insight
      kicker={A.measuresKicker(label.label, shortDate(top.firstDate))}
      sentence={top.moved >= 0 ? A.measuresSentence(label.label, signed(top.change!), label.unit) : [`${label.label} `, `${kg(top.last!)} ${label.unit}`, '']}
      tone="good"
      explain={A.measuresExplain}
    >
      {series.length > 1 && (
        <div>
          <Sparkline values={series.map((s) => s.v)} />
          <div className="flex justify-between text-[11px] text-neutral-500">
            <span>
              {shortDate(series[0]!.date)} · {kg(series[0]!.v)}
            </span>
            <span>
              {shortDate(series.at(-1)!.date)} · {kg(series.at(-1)!.v)}
            </span>
          </div>
        </div>
      )}
      {others.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {others.map((k) => {
            const m = p.measures[k]!
            return (
              <div key={k} className="rounded-2xl bg-neutral-100 px-2.5 py-2">
                <p className="font-display text-xl leading-none font-extrabold">
                  {kg(m.last!)} <span className="text-xs text-neutral-500">{MEASURE_LABELS[k].unit}</span>
                </p>
                <p className="mt-0.5 text-[10px] font-bold tracking-wider text-neutral-500 uppercase">{MEASURE_LABELS[k].label}</p>
                {m.change !== null && m.firstDate !== m.lastDate && <p className="text-[11px] font-semibold text-accent-700">{signed(m.change)}</p>}
              </div>
            )
          })}
        </div>
      )}
      {links}
    </Insight>
  )
}

function BurnSheet({ p }: { p: ProgressSummary }) {
  const e = p.expenditure
  const b = t.progress.burn
  const target = useProfile().data?.targets?.kcalTarget ?? null
  if (!e.ready) {
    const missing = [e.missing.days > 0 && b.missingDays(e.missing.days), e.missing.weighIns > 0 && b.missingWeighIns(e.missing.weighIns)]
      .filter(Boolean)
      .join(b.and)
    return <Insight kicker={A.last4} sentence={A.burnMissing(missing || '…')} tone="warn" explain={b.waiting} />
  }
  const diff = e.formula === null ? null : e.kcal - e.formula
  const after = diff === null ? '' : Math.abs(diff) < 50 ? A.burnSame : diff > 0 ? A.burnMore(diff) : A.burnLess(-diff)
  const s = A.burnSentence(e.kcal)
  const bars = [
    e.formula !== null && { label: A.burnFormula, kcal: e.formula, color: 'bg-neutral-400' },
    { label: A.burnReal, kcal: e.kcal, color: 'bg-accent-600' },
    target !== null && { label: A.burnTarget, kcal: target, color: 'bg-neutral-900' },
  ].filter((x) => !!x)
  const max = Math.max(...bars.map((x) => x.kcal)) * 1.1
  return (
    <Insight kicker={A.last4} sentence={[s[0], s[1], `${s[2]}${after}`]} tone="good" explain={b.how}>
      <div className="space-y-2.5">
        {bars.map((x) => (
          <div key={x.label}>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-neutral-500">{x.label}</span>
              <b>{x.kcal}</b>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-neutral-100">
              <div className={`h-full rounded-full ${x.color}`} style={{ width: `${(x.kcal / max) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <SmallStat value={e.intake} label={`${b.eaten} · ${b.eatenUnit}`} />
        <SmallStat value={signed(e.weightChangeKg)} label={`${b.weight} · ${b.weightUnit}`} />
      </div>
    </Insight>
  )
}

const weekday = new Intl.DateTimeFormat(intl, { weekday: 'narrow', timeZone: 'UTC' })

function ConsistencySheet({ p }: { p: ProgressSummary }) {
  const c = p.consistency
  const sentence = c.loggedDays ? A.consistencySentence(c.onTargetDays, c.loggedDays, A.consistencyWorkouts(c.sessions, c.plannedSessions)) : A.consistencyNone
  const tone = c.loggedDays && c.onTargetDays / c.loggedDays < 0.5 ? 'warn' : 'good'
  return (
    <Insight kicker={A.last4} sentence={sentence} tone={tone} explain={A.consistencyExplain}>
      {/* The 28 days, a week per row; the letters are the weekdays of the first row's days. */}
      <div>
        <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[10px] text-neutral-400">
          {c.days.slice(0, 7).map((d) => (
            <span key={d.date}>{weekday.format(new Date(`${d.date}T12:00:00Z`))}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {c.days.map((d) => (
            <div
              key={d.date}
              title={shortDate(d.date)}
              className={`grid h-7 place-items-center rounded-lg ${d.diary === 'on' ? 'bg-accent-600' : d.diary === 'off' ? 'bg-amber-500/70' : 'bg-neutral-100'}`}
            >
              {d.workout && <span className={`size-1.5 rounded-full ${d.diary === 'none' ? 'bg-neutral-900' : 'bg-current text-white'}`} />}
            </div>
          ))}
        </div>
        <div className="mt-2 flex gap-3 text-[11px] text-neutral-500">
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-sm bg-accent-600" /> {A.onTarget}
          </span>
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-sm bg-amber-500/70" /> {A.offTarget}
          </span>
          <span className="flex items-center gap-1">
            <span className="size-1.5 rounded-full bg-neutral-900" /> {A.workout}
          </span>
        </div>
      </div>
      {p.strength.length > 0 && (
        <div className="rounded-2xl bg-neutral-100 px-3">
          <p className="pt-2.5 text-[10px] font-bold tracking-wider text-neutral-500 uppercase">{A.strength}</p>
          <ul className="divide-y divide-neutral-200">
            {p.strength.slice(0, 3).map((s) => (
              <li key={s.exerciseId} className="flex items-baseline justify-between gap-3 py-2">
                <span className="truncate text-sm">{s.name}</span>
                <span className="shrink-0 text-right">
                  <b className="font-display text-xl font-extrabold">{kg(s.e1rm)}</b> <span className="text-xs text-neutral-500">kg</span>
                  {s.change !== null && <span className="ml-2 text-xs font-semibold text-accent-700">{t.progress.vsTwoMonths(signed(s.change))}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Insight>
  )
}
