import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Pager, Screen, type Page } from '@/web/components/Pager'
import { Chevron, Prep } from '@/web/components/Prep'
import { Sheet } from '@/web/components/Sheet'
import { Button, Kicker, Loading, MacroLine, Segmented } from '@/web/components/ui'
import { shopAmount } from '@/shared/shopping'
import { Waiting, waitFor } from '@/web/components/Waiting'
import type { MealSlot } from '@/shared/nutrition'
import { LEVELS, inLevel, type Level, type Place } from '@/shared/training'
import {
  STATUS_LABELS,
  proposalError,
  useApprove,
  useCorrectImport,
  useDiscard,
  useProposal,
  useRetry,
  type ImportDraft,
  type NutritionDraft,
  type Proposal,
  type TrainingDraft,
} from '@/web/lib/coach'
import { todayISO } from '@/web/lib/diary'
import { intl, t } from '@/web/lib/i18n'
import { useActivePlan } from '@/web/lib/plans'
import { useProfile } from '@/web/lib/profile'
import { targetLabel, useExercises, usePlaceResolver, useProgram, useTrainingToday } from '@/web/lib/training'

export const Route = createFileRoute('/coach/$id')({ component: ProposalPage })

type Exercise = { id: number; name: string; kind: string; timed?: boolean; sided?: boolean }

// Weekday 1-7 (1 = Monday) in the app's language, capitalised (1 Jan 2024 was a Monday). Inside a
// sentence use weekdayFormat.long as it is ("lunedì", "Monday").
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const weekdayFormat = { long: new Intl.DateTimeFormat(intl, { weekday: 'long' }), short: new Intl.DateTimeFormat(intl, { weekday: 'short' }) }
const dayName = (n: number, style: 'long' | 'short' = 'long') => capital(weekdayFormat[style].format(new Date(2024, 0, n)).replace('.', ''))
const WEEK = [1, 2, 3, 4, 5, 6, 7]

/*
  A draft on one screen: a summary card (why, warnings, what changes) and one card per training
  day or per meal, with Approva / Scarta always at the bottom.
*/
function ProposalPage() {
  const id = Number(Route.useParams().id)
  const { data, isLoading } = useProposal(id)
  const { data: catalog } = useExercises('')
  const navigate = useNavigate()
  const approve = useApprove()
  const discard = useDiscard()
  const [sheet, setSheet] = useState<{ title: string; body: ReactNode } | null>(null)

  if (isLoading) return <Loading />
  if (!data) return <p className="text-sm text-red-600">{t.coach.proposal.notFound}</p>

  const back = (
    <Link to="/coach/chat" className="shrink-0 rounded-full bg-neutral-100 px-4 py-2 text-xs font-bold tracking-wide uppercase">
      {t.coach.proposal.backToChat}
    </Link>
  )
  const imported = data.origin === 'importazione'
  const title = imported ? t.coach.proposal.imported.title : data.kind === 'scheda' ? t.coach.proposal.titleProgram : t.coach.proposal.titlePlan

  if (data.status === 'in_corso' || data.status === 'errore' || data.draft == null)
    return (
      <Screen title={title} action={back}>
        {data.status === 'in_corso' ? (
          <div className="space-y-3">
            <Waiting {...waitFor(data)} startedAt={data.createdAt} />
            <p className="text-center text-xs text-neutral-500">{t.coach.proposal.canLeave}</p>
          </div>
        ) : (
          <Failed p={data} />
        )}
      </Screen>
    )

  const byId = new Map((catalog ?? []).map((e) => [e.id, e]))
  if (imported)
    return (
      <Screen title={title} action={back}>
        {data.kind === 'piano_alimentare' ? <PlanImportReview p={data} /> : <ImportReview p={data} byId={byId} />}
      </Screen>
    )
  const summary: Page = {
    key: 'summary',
    label: t.coach.proposal.summary,
    content: <Summary p={data} open={setSheet} />,
  }
  const pages: Page[] =
    data.kind === 'scheda'
      ? [
          summary,
          ...(data.draft as TrainingDraft).days.map((day, i) => ({
            key: `day-${i}`,
            label: day.weekday ? dayName(day.weekday, 'short') : t.coach.proposal.dayShort(i + 1),
            content: <DayCard day={day} minutes={(data.draft as TrainingDraft).estimatedMinutes[i]} byId={byId} />,
          })),
        ]
      : [
          summary,
          // The week as it would be eaten: one card per day, Monday to Sunday.
          ...WEEK.map((w) => ({
            key: `day-${w}`,
            label: dayName(w, 'short'),
            content: <DayMenu d={data.draft as NutritionDraft} weekday={w} />,
          })),
          ...(data.shopping ? [{ key: 'shopping', label: t.nutrition.shopping.title, content: <DraftShopping list={data.shopping} /> }] : []),
        ]

  return (
    <Screen title={title} action={back}>
      <Pager pages={pages} maxTabs={9} />
      {data.status === 'bozza' && (
        <div className="space-y-1">
          {(approve.error || discard.error) && <p className="text-sm text-red-600">{(approve.error ?? discard.error)!.message}</p>}
          <div className="flex gap-2">
            <Button variant="secondary" disabled={discard.isPending} onClick={() => discard.mutate(data.id)}>
              {t.coach.proposal.discard}
            </Button>
            <Button
              className="flex-1"
              disabled={approve.isPending}
              onClick={() =>
                approve.mutate(data.id, {
                  onSuccess: (r) =>
                    r.kind === 'scheda'
                      ? navigate({ to: '/allenamento/schede/$id', params: { id: String(r.appliedId) } })
                      : navigate({ to: '/piano/$planId', params: { planId: String(r.appliedId) } }),
                })
              }
            >
              {data.targetId ? t.coach.proposal.approveUpdate : t.coach.proposal.approve}
            </Button>
          </div>
        </div>
      )}
      {data.status === 'approvata' && (
        <Link
          {...(data.kind === 'scheda'
            ? { to: '/allenamento/schede/$id', params: { id: String(data.appliedId) } }
            : { to: '/piano/$planId', params: { planId: String(data.appliedId) } })}
          className="block rounded-full bg-neutral-100 py-3 text-center text-sm font-bold tracking-wide uppercase"
        >
          {t.coach.proposal.approved(data.kind === 'scheda')}
        </Link>
      )}
      {data.status === 'scartata' && <p className="text-center text-sm text-neutral-500">{t.coach.proposal.discarded}</p>}
      {sheet && (
        <Sheet title={sheet.title} onClose={() => setSheet(null)}>
          {sheet.body}
        </Sheet>
      )}
    </Screen>
  )
}

// --- A program read from the trainer's PDF

const im = t.coach.proposal.imported
const shortDay = (name: string, i: number) => {
  const first = name.split(/[\s—–-]/)[0] ?? ''
  return first.length && first.length <= 3 ? first : t.coach.proposal.dayShort(i + 1)
}

/*
  The coach's copy of the trainer's program, to check before it exists: the summary (what it understood,
  in its words) and one card per day with every row as the trainer wrote it ("Nel PDF: …"), new
  exercises and doubts marked. Then the question: "L'ho capita bene?". Yes creates the program and makes
  it the active one; no asks what is wrong and a corrected copy follows.
*/
function ImportReview({ p, byId }: { p: Proposal; byId: Map<number, Exercise> }) {
  const d = p.draft as ImportDraft
  const navigate = useNavigate()
  const approve = useApprove()
  const discard = useDiscard()
  const correct = useCorrectImport()
  const [fixing, setFixing] = useState(false)
  const [message, setMessage] = useState('')
  const fresh = new Map(d.newExercises.map((n) => [n.id, n]))
  const info = (id: number) => (id < 0 ? fresh.get(id) : byId.get(id))
  const rows = d.days.flatMap((day) => day.exercises)
  const counts = im.counts(rows.length, rows.filter((r) => r.exerciseId < 0).length, rows.filter((r) => r.doubt).length)
  const error = approve.error ?? discard.error ?? correct.error

  const pages: Page[] = [
    {
      key: 'summary',
      label: t.coach.proposal.summary,
      content: (
        // One card: what was copied on top, then what the coach understood, the trainer's notes and any
        // warning, scrolling inside the card when they do not fit.
        <div className="flex h-full flex-col rounded-3xl bg-neutral-50 p-4">
          <div className="shrink-0 space-y-1">
            <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{im.kicker}</p>
            <p className="font-display text-3xl leading-none font-extrabold uppercase">{d.name}</p>
            <p className="text-sm text-neutral-500">
              {[d.weeks && t.coach.proposal.weeks(d.weeks), t.coach.proposal.days(d.days.length), counts].filter(Boolean).join(' · ')}
            </p>
          </div>
          <div className="mt-3 min-h-0 flex-1 space-y-4 overflow-y-auto border-t border-neutral-200 pt-3 text-sm leading-relaxed">
            {p.explanation && <p className="whitespace-pre-line text-neutral-700">{p.explanation}</p>}
            {d.notes && (
              <div>
                <p className="text-[11px] font-bold tracking-wider text-neutral-500 uppercase">{im.trainerNotes}</p>
                <p className="mt-1 whitespace-pre-line text-neutral-600">{d.notes}</p>
              </div>
            )}
            {p.warnings.length > 0 && (
              <ul className="space-y-1 text-amber-600">
                {p.warnings.map((w) => (
                  <li key={w}>
                    <Marked text={w} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ),
    },
    ...d.days.map((day, i) => ({
      key: `day-${i}`,
      // The trainer's day names are often letters ("D (casa)" → D).
      label: day.weekday ? dayName(day.weekday, 'short') : shortDay(day.name, i),
      content: (
        <div className="space-y-2">
          <div>
            <p className="font-display text-3xl leading-none font-extrabold uppercase">{day.name}</p>
            {day.weekday && <p className="mt-1 text-xs font-semibold tracking-wider text-neutral-500 uppercase">{dayName(day.weekday)}</p>}
          </div>
          <ol className="divide-y divide-neutral-200 rounded-3xl bg-neutral-50 px-4">
            {day.exercises.map((e, j) => {
              const ex = info(e.exerciseId)
              const isNew = e.exerciseId < 0
              // Rows the trainer pairs: the superset joins this one to the next.
              const paired = !!e.supersetWithNext || !!day.exercises[j - 1]?.supersetWithNext
              return (
                <li key={j} className="space-y-0.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{ex?.name ?? t.coach.proposal.exercise(e.exerciseId)}</span>
                    {paired && (
                      <span className="shrink-0 rounded-full bg-neutral-200 px-2 py-0.5 text-[10px] font-bold tracking-wider text-neutral-700 uppercase">
                        {t.training.program.supersetTag}
                      </span>
                    )}
                    {isNew && (
                      <span className="shrink-0 rounded-full bg-accent-600/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-accent-700 uppercase">
                        {im.fresh}
                      </span>
                    )}
                    {e.doubt && (
                      <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-amber-600 uppercase">
                        {im.check}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-neutral-700">
                    {targetLabel({ ...e, cardioType: null, exercise: { kind: ex?.kind ?? 'pesi', timed: ex?.timed, sided: ex?.sided } }, { long: true })}
                  </p>
                  {e.notes && <p className="text-xs text-neutral-500">{e.notes}</p>}
                  {isNew && <p className="text-xs text-accent-700">{im.freshHint}</p>}
                  {e.doubt && <p className="text-xs text-amber-600">{e.doubt}</p>}
                  {e.source && <p className="truncate text-[11px] text-neutral-400">{im.inPdf(e.source)}</p>}
                </li>
              )
            })}
          </ol>
        </div>
      ),
    })),
  ]

  return (
    <>
      <Pager pages={pages} maxTabs={9} />
      {p.status === 'bozza' && (
        <div className="space-y-2">
          <p className="text-center font-display text-2xl leading-none font-extrabold uppercase">{im.question}</p>
          {error && <p className="text-sm text-red-600">{error.message}</p>}
          <div className="flex gap-2">
            <Button variant="secondary" disabled={correct.isPending} onClick={() => setFixing(true)}>
              {im.no}
            </Button>
            <Button
              className="flex-1"
              disabled={approve.isPending}
              onClick={() => approve.mutate(p.id, { onSuccess: (r) => void navigate({ to: '/allenamento/schede/$id', params: { id: String(r.appliedId) } }) })}
            >
              {im.yes}
            </Button>
          </div>
          <button
            type="button"
            className="hit w-full py-1 text-center text-sm text-neutral-500"
            disabled={discard.isPending}
            onClick={() => discard.mutate(p.id)}
          >
            {t.coach.proposal.discard}
          </button>
        </div>
      )}
      {p.status === 'approvata' && (
        <Link
          to="/allenamento/schede/$id"
          params={{ id: String(p.appliedId) }}
          className="block rounded-full bg-neutral-100 py-3 text-center text-sm font-bold tracking-wide uppercase"
        >
          {t.coach.proposal.approved(true)}
        </Link>
      )}
      {p.status === 'scartata' && <p className="text-center text-sm text-neutral-500">{t.coach.proposal.discarded}</p>}
      {fixing && (
        <Sheet title={im.correctTitle} onClose={() => setFixing(false)}>
          <p className="mb-3 text-sm text-neutral-500">{im.correctHint}</p>
          <textarea
            className="min-h-28 w-full rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-base text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-accent-600"
            value={message}
            maxLength={1000}
            placeholder={im.correctPlaceholder}
            onChange={(e) => setMessage(e.target.value)}
          />
          {correct.error && <p className="mt-2 text-sm text-red-600">{correct.error.message}</p>}
          <Button
            className="mt-3 w-full"
            disabled={!message.trim() || correct.isPending}
            onClick={() =>
              correct.mutate(
                { proposalId: p.id, message: message.trim() },
                {
                  onSuccess: (r) => {
                    setFixing(false)
                    void navigate({ to: '/coach/$id', params: { id: String(r.id) } })
                  },
                },
              )
            }
          >
            {im.correctSend}
          </Button>
        </Sheet>
      )}
    </>
  )
}

// --- A meal plan read from the nutritionist's document

const ip = t.coach.proposal.importedPlan

/*
  The coach's copy of the nutritionist's plan, to check before it exists: the summary (what it understood,
  how many alternatives, what it estimated) with the plan's daily kcal against the person's target, then
  one card per meal with its alternatives as written ("Nel PDF: …"), estimated foods and doubts marked.
  When the plan is more than 10% off the target, the person can take the nutritionist's kcal as the
  target on approval (an adjustment, undone from the profile). Then "L'ho capito bene?", as the program.
*/
function PlanImportReview({ p }: { p: Proposal }) {
  const d = p.draft as NutritionDraft
  const navigate = useNavigate()
  const approve = useApprove()
  const discard = useDiscard()
  const correct = useCorrectImport()
  const target = useProfile().data?.targets?.kcalTarget ?? null
  const planKcal = d.dietitianKcal ?? null
  const off = !!target && !!planKcal && Math.abs(planKcal - target) > target * 0.1
  const [useDietitian, setUseDietitian] = useState(true)
  const [fixing, setFixing] = useState(false)
  const [message, setMessage] = useState('')
  const items = d.options.flatMap((o) => o.items)
  const counts = ip.counts(
    d.slots.length,
    d.options.length,
    (d.newFoods ?? []).length,
    items.filter((i) => i.doubt).length + d.options.filter((o) => o.doubt).length,
  )
  const error = approve.error ?? discard.error ?? correct.error
  const daysOf = (index: number) => {
    const days = d.schedule.filter((c) => c.option === index).map((c) => c.weekday)
    return days.length === 7 ? ip.everyDay : days.length ? ip.days(days.map((n) => dayName(n, 'short')).join(' · ')) : null
  }

  const pages: Page[] = [
    {
      key: 'summary',
      label: t.coach.proposal.summary,
      content: (
        <div className="flex h-full flex-col rounded-3xl bg-neutral-50 p-4">
          <div className="shrink-0 space-y-1">
            <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{ip.kicker}</p>
            <p className="font-display text-3xl leading-none font-extrabold uppercase">{d.name}</p>
            <p className="text-sm text-neutral-500">{[d.weeks && t.coach.proposal.weeks(d.weeks), counts].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="mt-3 min-h-0 flex-1 space-y-4 overflow-y-auto border-t border-neutral-200 pt-3 text-sm leading-relaxed">
            {planKcal && target && (
              <div className="space-y-2 rounded-2xl bg-neutral-100 p-3">
                <p className="text-neutral-700">
                  <b className="font-semibold text-neutral-900">{ip.planKcal(planKcal)}</b>, {ip.yourTarget(target)}.
                </p>
                {off ? (
                  p.status === 'bozza' && (
                    <label className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-5 shrink-0 accent-[var(--color-accent-600)]"
                        checked={useDietitian}
                        onChange={(e) => setUseDietitian(e.target.checked)}
                      />
                      <span>
                        <span className="block font-semibold text-neutral-900">{ip.useDietitian(planKcal)}</span>
                        <span className="block text-xs text-neutral-500">{ip.useDietitianHint}</span>
                      </span>
                    </label>
                  )
                ) : (
                  <p className="text-xs text-accent-700">{ip.inLine}</p>
                )}
              </div>
            )}
            <p className="text-neutral-700">{ip.intro}</p>
            {(d.newFoods ?? []).length > 0 && <p className="text-neutral-700">{ip.estimatedHint}</p>}
            {p.warnings.length > 0 && (
              <ul className="space-y-1 text-amber-600">
                {p.warnings.map((w) => (
                  <li key={w}>
                    <Marked text={w} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ),
    },
    ...d.slots.map((slot) => ({
      key: slot,
      label: t.labels.slots[slot],
      content: (
        <div className="space-y-2">
          <p className="font-display text-3xl leading-none font-extrabold uppercase">{t.labels.slots[slot]}</p>
          {d.options.map((o, index) =>
            o.mealSlot !== slot ? null : (
              <div key={index} className="space-y-1.5 rounded-3xl bg-neutral-50 p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-semibold">{o.name}</p>
                  <p className="shrink-0 text-xs text-neutral-500">
                    <b className="font-display text-lg leading-none font-extrabold text-neutral-900 tabular-nums">{Math.round(o.totals.kcal)}</b> kcal
                  </p>
                </div>
                <ul className="space-y-1">
                  {o.items.map((it, j) => (
                    <li key={j} className="text-xs">
                      <p className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 text-neutral-700">
                          {it.name} <b className="font-semibold text-neutral-900">{`${Math.round(it.quantity)} ${it.unit}`}</b>
                        </span>
                        {it.newFood && (
                          <span className="shrink-0 rounded-full bg-accent-600/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-accent-700 uppercase">
                            {ip.estimated}
                          </span>
                        )}
                      </p>
                      {it.doubt && <p className="text-amber-600">{it.doubt}</p>}
                      {it.source && (it.doubt || it.newFood) && <p className="truncate text-[11px] text-neutral-400">{im.inPdf(it.source)}</p>}
                    </li>
                  ))}
                </ul>
                {o.notes && (
                  <p className="text-xs text-neutral-600">
                    <span className="font-semibold text-neutral-800">{ip.notes}:</span> {o.notes}
                  </p>
                )}
                {o.doubt && <p className="text-xs text-amber-600">{o.doubt}</p>}
                {daysOf(index) && <p className="text-[10px] font-bold tracking-wider text-accent-700 uppercase">{daysOf(index)}</p>}
              </div>
            ),
          )}
        </div>
      ),
    })),
  ]

  return (
    <>
      <Pager pages={pages} maxTabs={9} />
      {p.status === 'bozza' && (
        <div className="space-y-2">
          <p className="text-center font-display text-2xl leading-none font-extrabold uppercase">{ip.question}</p>
          {error && <p className="text-sm text-red-600">{error.message}</p>}
          <div className="flex gap-2">
            <Button variant="secondary" disabled={correct.isPending} onClick={() => setFixing(true)}>
              {im.no}
            </Button>
            <Button
              className="flex-1"
              disabled={approve.isPending}
              onClick={() =>
                approve.mutate(
                  { id: p.id, dietitianTarget: off && useDietitian },
                  { onSuccess: (r) => void navigate({ to: '/piano/$planId', params: { planId: String(r.appliedId) } }) },
                )
              }
            >
              {ip.yes}
            </Button>
          </div>
          <button
            type="button"
            className="hit w-full py-1 text-center text-sm text-neutral-500"
            disabled={discard.isPending}
            onClick={() => discard.mutate(p.id)}
          >
            {t.coach.proposal.discard}
          </button>
        </div>
      )}
      {p.status === 'approvata' && (
        <Link
          to="/piano/$planId"
          params={{ planId: String(p.appliedId) }}
          className="block rounded-full bg-neutral-100 py-3 text-center text-sm font-bold tracking-wide uppercase"
        >
          {t.coach.proposal.approved(false)}
        </Link>
      )}
      {p.status === 'scartata' && <p className="text-center text-sm text-neutral-500">{t.coach.proposal.discarded}</p>}
      {fixing && (
        <Sheet title={im.correctTitle} onClose={() => setFixing(false)}>
          <p className="mb-3 text-sm text-neutral-500">{ip.correctHint}</p>
          <textarea
            className="min-h-28 w-full rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-base text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-accent-600"
            value={message}
            maxLength={1000}
            placeholder={ip.correctPlaceholder}
            onChange={(e) => setMessage(e.target.value)}
          />
          {correct.error && <p className="mt-2 text-sm text-red-600">{correct.error.message}</p>}
          <Button
            className="mt-3 w-full"
            disabled={!message.trim() || correct.isPending}
            onClick={() =>
              correct.mutate(
                { proposalId: p.id, message: message.trim() },
                {
                  onSuccess: (r) => {
                    setFixing(false)
                    void navigate({ to: '/coach/$id', params: { id: String(r.id) } })
                  },
                },
              )
            }
          >
            {ip.correctSend}
          </Button>
        </Sheet>
      )}
    </>
  )
}

// --- Summary

// Exercises with no alternative at a place → one line per place. Since 2026-11-09 they come as data
// (draft.noAlternative); older drafts carry them as Italian warnings ("Casa: "X" non ha un'alternativa…").
function groupWarnings(p: Proposal) {
  const groups = new Map<string, string[]>()
  const add = (place: string, name: string) => groups.set(place, [...(groups.get(place) ?? []), name])
  if (p.kind === 'scheda') for (const m of (p.draft as TrainingDraft).noAlternative ?? []) add(t.labels.places[m.place], m.exercise)
  const other: string[] = []
  for (const w of p.warnings) {
    const m = w.match(/^(.+?): "(.+?)" non ha un'alternativa/)
    if (m) add(m[1]!, m[2]!)
    else other.push(w.replace(/^(Non risolto|Unresolved): /, ''))
  }
  return [
    ...[...groups].map(([place, names]) => ({ title: t.coach.proposal.noAlternative(place, names.length), items: names })),
    ...other.map((w) => ({ title: w, items: [] as string[] })),
  ]
}

// Warnings mark what matters with **…** (dish, food, the number that is off); older drafts quote it.
const MARK = /\*\*(.+?)\*\*|"(.+?)"/g
const plain = (text: string) => text.replace(MARK, (_, a?: string, b?: string) => a ?? b ?? '')
function Marked({ text }: { text: string }) {
  const parts: ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(MARK)) {
    parts.push(text.slice(last, m.index))
    parts.push(
      <b key={m.index} className="font-semibold text-neutral-900">
        {m[1] ?? m[2]}
      </b>,
    )
    last = m.index + m[0].length
  }
  parts.push(text.slice(last))
  return <p>{parts}</p>
}

// The season a plan was made for: from its month when the draft has it, else the stored Italian text.
function seasonLabel(d: NutritionDraft) {
  if (!d.month) return d.season
  const m = d.month
  const season = m === 12 || m <= 2 ? 'inverno' : m <= 5 ? 'primavera' : m <= 8 ? 'estate' : 'autunno'
  return `${t.coach.proposal.seasons[season]} · ${new Intl.DateTimeFormat(intl, { month: 'long' }).format(new Date(2024, m - 1, 1))}`
}

function Summary({ p, open }: { p: Proposal; open: (s: { title: string; body: ReactNode }) => void }) {
  const changes = useChanges(p)
  const warnings = groupWarnings(p)
  const tr = p.kind === 'scheda' ? (p.draft as TrainingDraft) : null
  const n = p.kind === 'piano_alimentare' ? (p.draft as NutritionDraft) : null

  return (
    // Column filling the card: the explanation takes whatever height is left.
    <div className="flex h-full flex-col gap-2">
      <div className="shrink-0 space-y-2 rounded-3xl bg-neutral-50 p-4">
        <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">
          {STATUS_LABELS[p.status]}
          {p.origin === 'revisione' ? ` · ${t.coach.review}` : ''}
        </p>
        <p className="font-display text-3xl leading-none font-extrabold uppercase">{tr?.name ?? n?.name}</p>
        <p className="text-sm text-neutral-500">
          {tr
            ? [tr.goal, tr.weeks && t.coach.proposal.weeks(tr.weeks), t.coach.proposal.days(tr.days.length)].filter(Boolean).join(' · ')
            : n && (
                <>
                  {n.kcalTarget} kcal · <MacroLine protein={n.protein} carbs={n.carbs} fat={n.fat} unit=" g" />
                  {seasonLabel(n) && ` · ${t.coach.proposal.inSeason(seasonLabel(n)!)}`}
                  {n.weeks && ` · ${t.coach.proposal.weeks(n.weeks)}`}
                </>
              )}
        </p>
        {p.request && <p className="text-sm">“{p.request}”</p>}
      </div>

      {p.explanation && <Explanation text={p.explanation} onOpen={() => open({ title: t.coach.proposal.why, body: <Why p={p} /> })} />}

      {warnings.length > 0 && (
        <button
          type="button"
          className="block w-full shrink-0 space-y-1 rounded-2xl bg-amber-50 p-4 text-left text-sm text-amber-700"
          onClick={() =>
            open({
              title: t.coach.proposal.warnings,
              body: (
                <div className="space-y-4">
                  <ul className="space-y-3">
                    {warnings.map((w) => (
                      <li key={w.title} className="flex gap-3 text-[15px] leading-snug text-neutral-600">
                        <span className="mt-[7px] size-2 shrink-0 rounded-full bg-amber-500" />
                        <div className="min-w-0">
                          <Marked text={w.title} />
                          {w.items.length > 0 && <p className="mt-0.5 font-semibold text-neutral-900">{w.items.join(', ')}</p>}
                        </div>
                      </li>
                    ))}
                  </ul>
                  {warnings.some((w) => w.items.length) && <p className="text-xs text-neutral-500">{t.coach.proposal.noAlternativeHint}</p>}
                </div>
              ),
            })
          }
        >
          <OpenHead title={`⚠ ${t.coach.proposal.warningCount(warnings.length)}`} />
          {warnings.slice(0, 2).map((w) => (
            <p key={w.title} className="line-clamp-1">
              {plain(w.title)}
            </p>
          ))}
          {warnings.length > 2 && <p className="text-xs">{t.coach.proposal.moreWarnings(warnings.length - 2)}</p>}
        </button>
      )}

      {n && n.missingProducts.length > 0 && (
        <button
          type="button"
          className="block w-full shrink-0 rounded-2xl bg-neutral-50 p-4 text-left text-sm"
          onClick={() =>
            open({
              title: t.coach.proposal.missingTitle,
              body: (
                <ul className="space-y-2">
                  {n.missingProducts.map((m) => (
                    <li key={m.name}>
                      <b className="text-neutral-900">{m.name}</b>
                      {m.why && <span> · {m.why}</span>}
                    </li>
                  ))}
                </ul>
              ),
            })
          }
        >
          <OpenHead title={t.coach.proposal.missingCount(n.missingProducts.length)} />
          <p className="line-clamp-1 text-xs text-neutral-500">{n.missingProducts.map((m) => m.name).join(', ')}</p>
        </button>
      )}

      {changes && (
        <button
          type="button"
          disabled={!changes.length}
          onClick={() =>
            open({
              title: t.coach.proposal.changesTitle,
              body: (
                <ul className="space-y-4">
                  {changes.map((c) => (
                    <li key={c.title}>
                      <p className="font-semibold text-neutral-900">{c.title}</p>
                      {c.items.length > 0 && (
                        <ul className="mt-1 space-y-0.5">
                          {c.items.map((i) => (
                            <li key={i}>· {i}</li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              ),
            })
          }
          className="block w-full shrink-0 rounded-2xl bg-accent-50 p-4 text-left text-sm ring-1 ring-accent-200"
        >
          <OpenHead title={t.coach.proposal.changesHead} hideOpen={!changes.length} />
          {changes.length ? (
            <ul className="mt-1 space-y-0.5">
              {changes.slice(0, 3).map((c) => (
                <li key={c.title} className="line-clamp-1">
                  {c.title}
                  {c.items.length > 0 && <span className="text-neutral-500">: {c.items.join(', ')}</span>}
                </li>
              ))}
              {changes.length > 3 && <li className="text-xs text-neutral-500">{t.coach.proposal.moreChanges(changes.length - 3)}</li>}
            </ul>
          ) : (
            <p className="text-neutral-600">{t.coach.proposal.sameStructure}</p>
          )}
        </button>
      )}
    </div>
  )
}

// The coach's reasoning, using all the height the card has left; fades out with "Leggi tutto" only when cut.
function Explanation({ text, onOpen }: { text: string; onOpen: () => void }) {
  const box = useRef<HTMLParagraphElement>(null)
  const [cut, setCut] = useState(false)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const check = () => setCut(el.scrollHeight > el.clientHeight + 1)
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [text])
  return (
    <button type="button" className="relative flex min-h-28 flex-1 flex-col gap-1 rounded-2xl bg-neutral-50 p-4 text-left" onClick={onOpen}>
      <OpenHead title={t.coach.proposal.why} />
      <p ref={box} className="min-h-0 flex-1 overflow-hidden text-sm leading-relaxed whitespace-pre-line text-neutral-600">
        {text}
      </p>
      {cut && <span className="pointer-events-none absolute inset-x-4 bottom-4 h-10 bg-gradient-to-t from-neutral-50 to-transparent" />}
    </button>
  )
}

// Same header on every summary card that opens a sheet: what it is, and "Apri ›".
function OpenHead({ title, hideOpen }: { title: string; hideOpen?: boolean }) {
  return (
    <span className="flex items-baseline justify-between gap-3">
      <span className="min-w-0 truncate font-semibold">{title}</span>
      {!hideOpen && <span className="shrink-0 text-[11px] font-bold tracking-wide text-accent-700 uppercase">{t.coach.proposal.open}</span>}
    </span>
  )
}

function Why({ p }: { p: Proposal }) {
  const notes = p.kind === 'scheda' ? (p.draft as TrainingDraft).notes : null
  return (
    <div className="space-y-3">
      <p className="leading-relaxed whitespace-pre-line">{p.explanation}</p>
      {notes && <p className="leading-relaxed whitespace-pre-line text-neutral-500">{notes}</p>}
      <details className="text-xs">
        <summary className="cursor-pointer">{t.coach.proposal.sent(p.model)}</summary>
        <pre className="mt-2 max-h-72 overflow-auto rounded bg-neutral-100 p-2 break-words whitespace-pre-wrap">{JSON.stringify(p.sent, null, 1)}</pre>
      </details>
    </div>
  )
}

// --- Training day

// Model notes often just repeat the name ("Plank - core", "Panca inclinata manubri"): keep only what adds something.
const words = (t: string) => t.toLowerCase().match(/[a-zà-ù]{3,}/g) ?? []
function usefulNote(note: string | null | undefined, name: string) {
  if (!note) return null
  const rest = (note.toLowerCase().startsWith(name.toLowerCase()) ? note.slice(name.length) : note).replace(/^\s*[-–:·]\s*/, '').trim()
  const own = new Set(words(name))
  return rest.length > 2 && !words(rest).every((w) => own.has(w)) ? rest : null
}

function DayCard({ day, minutes, byId }: { day: TrainingDraft['days'][number]; minutes?: Record<Level, number>; byId: Map<number, Exercise> }) {
  const [level, setLevel] = useState<Level>(2)
  const places = (useProfile().data?.profile?.trainingPlaces ?? []) as Place[]
  const [chosen, setPlace] = useState<Place | null>(null)
  const place = chosen ?? places[0] ?? null
  const resolve = usePlaceResolver(place)
  const rows = day.exercises.filter((e) => inLevel({ minLevel: e.minLevel ?? 1, maxLevel: e.maxLevel ?? 3 }, level))
  const resolved = resolve(rows.map((e) => ({ exerciseId: e.exerciseId, name: byId.get(e.exerciseId)?.name ?? t.coach.proposal.exercise(e.exerciseId) })))
  const skipped = resolved.filter((r) => r.missing).length
  return (
    <div className="space-y-2">
      <div>
        <p className="font-display text-3xl leading-none font-extrabold uppercase">{day.name}</p>
        {day.weekday && <p className="mt-1 text-xs font-semibold tracking-wider text-neutral-500 uppercase">{dayName(day.weekday)}</p>}
      </div>
      <Segmented
        value={String(level)}
        options={LEVELS.map((l) => ({ value: String(l.value), label: `${t.labels.levels[l.value]}${minutes ? ` ${minutes[l.value]}′` : ''}` }))}
        onChange={(v) => setLevel(Number(v) as Level)}
      />
      {/* One program for all places: the app swaps exercises for the place you train in. */}
      {places.length > 1 && place && (
        <Segmented value={place} options={places.map((p) => ({ value: p, label: t.labels.places[p] }))} onChange={(v) => setPlace(v as Place)} />
      )}
      {skipped > 0 && <p className="text-xs text-amber-600">{t.coach.proposal.skipHere(skipped)}</p>}
      <ol className="divide-y divide-neutral-200 rounded-3xl bg-neutral-50 px-4">
        {rows.map((e, i) => {
          const ex = byId.get(e.exerciseId)
          const planned = ex?.name ?? t.coach.proposal.exercise(e.exerciseId)
          const here = resolved[i]!
          const note = here.insteadOf
            ? t.coach.proposal.insteadOf(here.insteadOf)
            : here.missing
              ? t.coach.proposal.skipNoEquipment
              : (e.cardioType ?? usefulNote(e.notes, planned))
          return (
            <li key={`${e.exerciseId}-${i}`} className={here.missing ? 'flex items-center gap-3 py-2 opacity-50' : 'flex items-center gap-3 py-2'}>
              <span className="w-4 shrink-0 text-xs text-neutral-400">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className={here.missing ? 'block truncate text-sm font-medium line-through' : 'block truncate text-sm font-medium'}>{here.name}</span>
                {note && (
                  <span
                    className={
                      here.insteadOf
                        ? 'block truncate text-xs text-accent-700'
                        : here.missing
                          ? 'block truncate text-xs text-amber-600'
                          : 'block truncate text-xs text-neutral-500'
                    }
                  >
                    {note}
                  </span>
                )}
              </span>
              <span className="shrink-0 text-right font-display text-lg leading-none font-bold whitespace-nowrap">
                {targetLabel({ ...e, cardioType: null, exercise: { kind: ex?.kind ?? 'pesi' } })}
              </span>
            </li>
          )
        })}
        {!rows.length && <li className="py-3 text-sm text-neutral-500">{t.coach.proposal.noExercises}</li>}
      </ol>
    </div>
  )
}

// --- Meal

// One day of the proposed week: each meal with the option planned that day, ingredients in full, day totals.
type Dish = NutritionDraft['options'][number]

// One day of the proposed week: each meal is a card with the dish planned that day; tapping it opens
// the meal with every dish it offers (the others are interchangeable any day: same calories).
function DayMenu({ d, weekday }: { d: NutritionDraft; weekday: number }) {
  const [open, setOpen] = useState<{ slot: MealSlot; today?: Dish; others: Dish[] } | null>(null)
  const meals = d.slots.map((slot) => {
    const cell = d.schedule.find((c) => c.weekday === weekday && c.mealSlot === slot)
    const today = cell ? d.options[cell.option] : undefined
    return { slot, today, others: d.options.filter((o) => o.mealSlot === slot && o !== today) }
  })
  const day = meals.reduce(
    (sum, m) => ({
      kcal: sum.kcal + (m.today?.totals.kcal ?? 0),
      protein: sum.protein + (m.today?.totals.protein ?? 0),
      carbs: sum.carbs + (m.today?.totals.carbs ?? 0),
      fat: sum.fat + (m.today?.totals.fat ?? 0),
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  )
  return (
    <div className="space-y-2">
      <div>
        <p className="font-display text-3xl leading-none font-extrabold uppercase">{dayName(weekday)}</p>
        <p className="mt-1 text-xs font-semibold tracking-wider text-neutral-500 uppercase">
          ~{Math.round(day.kcal)} kcal · <MacroLine protein={Math.round(day.protein)} carbs={Math.round(day.carbs)} fat={Math.round(day.fat)} />
        </p>
      </div>
      <ul className="space-y-2">
        {meals.map((m) => (
          <li key={m.slot}>
            <button type="button" onClick={() => setOpen(m)} className="block w-full space-y-1.5 rounded-2xl bg-neutral-50 p-3.5 text-left">
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{t.labels.slots[m.slot]}</span>
                {m.others.length > 0 && (
                  <span className="shrink-0 text-[11px] font-bold tracking-wide text-accent-700 uppercase">{t.coach.proposal.moreDishes(m.others.length)}</span>
                )}
              </span>
              {m.today ? <DishBody dish={m.today} /> : <span className="block text-sm text-neutral-500">—</span>}
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <Sheet title={t.labels.slots[open.slot]} onClose={() => setOpen(null)}>
          {open.today && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">
                {t.coach.proposal.plannedOn(weekdayFormat.long.format(new Date(2024, 0, weekday)))}
              </p>
              <DishBody dish={open.today} withPrep />
            </div>
          )}
          {open.others.length > 0 && (
            <div className="space-y-2 border-t border-neutral-200 pt-3">
              <p className="text-[11px] font-bold tracking-wider text-neutral-500 uppercase">{t.coach.proposal.otherDishes}</p>
              {open.others.map((o) => (
                <OtherDish key={o.name} dish={o} />
              ))}
            </div>
          )}
        </Sheet>
      )}
    </div>
  )
}

// An alternative dish in the meal's sheet: one line (name, kcal) that opens its ingredients and prep.
function OtherDish({ dish }: { dish: Dish }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-2xl ring-1 ring-neutral-200">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 px-3 py-3 text-left">
        <span className="min-w-0 flex-1 leading-snug font-semibold text-neutral-900">{dish.name}</span>
        <span className="shrink-0 font-display text-lg leading-none font-bold text-neutral-900">{Math.round(dish.totals.kcal)} kcal</span>
        <Chevron open={open} />
      </button>
      {open && (
        <div className="space-y-1.5 px-3 pb-3">
          <Ingredients dish={dish} />
          <Prep text={dish.prep} />
        </div>
      )}
    </div>
  )
}

// What the week of this draft would make you buy, by aisle (read-only: the ticks live in Spesa once approved).
function DraftShopping({ list }: { list: NonNullable<Proposal['shopping']> }) {
  const count = list.aisles.reduce((n, a) => n + a.lines.length, 0)
  const aisleName = (name: string) => (t.nutrition.shopping.aisles as Record<string, string | undefined>)[name] ?? name
  return (
    <div className="space-y-3">
      <div>
        <p className="font-display text-3xl leading-none font-extrabold uppercase">{t.nutrition.shopping.title}</p>
        <p className="mt-1 text-xs font-semibold tracking-wider text-neutral-500 uppercase">{t.coach.proposal.shoppingSummary(list.meals, count)}</p>
      </div>
      {list.aisles.map((aisle) => (
        <div key={aisle.name} className="space-y-1">
          <Kicker>{aisleName(aisle.name)}</Kicker>
          <ul className="divide-y divide-neutral-200 rounded-2xl bg-neutral-50 px-4">
            {aisle.lines.map((l) => (
              <li key={l.productId} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                <span className="min-w-0">{l.name}</span>
                <span className="shrink-0 text-neutral-500 tabular-nums">{shopAmount(l.need, l, intl)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

function Ingredients({ dish }: { dish: Dish }) {
  return (
    <span className="block space-y-0.5 border-l-2 border-neutral-200 pl-2.5 text-sm text-neutral-600">
      {dish.items.map((it) => (
        <span key={it.name} className="flex justify-between gap-3">
          <span className="min-w-0">{it.name}</span>
          <span className="shrink-0 text-neutral-500 tabular-nums">
            {it.quantity} {it.unit}
          </span>
        </span>
      ))}
    </span>
  )
}

// A dish: name and kcal, then its ingredients with quantities.
function DishBody({ dish, withPrep }: { dish: Dish; withPrep?: boolean }) {
  return (
    <span className="block space-y-1.5">
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 leading-snug font-semibold text-neutral-900">{dish.name}</span>
        <span className="shrink-0 font-display text-lg leading-none font-bold text-neutral-900">{Math.round(dish.totals.kcal)} kcal</span>
      </span>
      <Ingredients dish={dish} />
      {withPrep && <Prep text={dish.prep} />}
    </span>
  )
}

// --- What approving would change, compared with what is active now (null: nothing to compare).

type Change = { title: string; items: string[] }
const C = t.coach.proposal.changes

function useChanges(p: Proposal): Change[] | null {
  const plan = useActivePlan()
  const targets = useProfile().data?.targets
  const training = useTrainingToday(todayISO())
  const target = useProgram(p.kind === 'scheda' ? p.targetId : null)
  const { data: catalog } = useExercises('')
  const name = (id: number) => catalog?.find((e) => e.id === id)?.name ?? `#${id}`
  const lines: Change[] = []

  if (p.status !== 'bozza') return null
  if (p.kind === 'piano_alimentare') {
    const cur = plan.data
    if (!cur) return null
    const d = p.draft as NutritionDraft
    if (targets && targets.kcalTarget !== d.kcalTarget) lines.push({ title: C.target(targets.kcalTarget, d.kcalTarget), items: [C.targetWhy] })
    const before = new Set(cur.slots.flatMap((s) => s.options.map((o) => o.name)))
    const after = new Set(d.options.map((o) => o.name))
    const added = [...after].filter((x) => !before.has(x))
    const removed = [...before].filter((x) => !after.has(x))
    if (added.length) lines.push({ title: C.added(added.length), items: added })
    if (removed.length) lines.push({ title: C.removed(removed.length), items: removed })
  } else {
    // A draft that edits a program is compared with that program; a new one with the active program.
    const cur = p.targetId ? target.data : training.data?.program
    if (!cur) return null
    const d = p.draft as TrainingDraft
    if (cur.days.length !== d.days.length) lines.push({ title: C.days(cur.days.length, d.days.length), items: [] })
    d.days.forEach((day, i) => {
      const old = cur.days.find((x) => x.name === day.name) ?? cur.days[i]
      if (!old) return lines.push({ title: C.newDay(day.name), items: day.exercises.map((e) => name(e.exerciseId)) })
      const was = new Set(old.exercises.map((e) => e.exerciseId))
      const now = new Set(day.exercises.map((e) => e.exerciseId))
      const add = [...now].filter((x) => !was.has(x)).map(name)
      const del = [...was].filter((x) => !now.has(x)).map(name)
      if (add.length || del.length) lines.push({ title: day.name, items: [...add.map((x) => `+ ${x}`), ...del.map((x) => `− ${x}`)] })
    })
  }
  return lines
}

// A draft that didn't come out: say why, and offer to ask again (a new generation, within the limits).
function Failed({ p }: { p: Proposal }) {
  const navigate = useNavigate()
  const retry = useRetry()
  const discard = useDiscard()
  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="space-y-2 rounded-3xl bg-neutral-50 p-5">
        <p className="text-[11px] font-bold tracking-wider text-red-600 uppercase">{t.coach.proposal.failedLabel}</p>
        <p className="font-display text-3xl leading-none font-extrabold uppercase">{t.coach.proposal.failedTitle}</p>
        <p className="text-sm text-neutral-600">{proposalError(p.error) ?? t.coach.proposal.noProposal}</p>
        {p.request && <p className="text-xs text-neutral-500 italic">{t.coach.proposal.youAsked(p.request)}</p>}
        <p className="text-xs text-neutral-500">{t.coach.proposal.failedHint}</p>
      </div>
      {(retry.error || discard.error) && <p className="text-sm text-red-600">{(retry.error ?? discard.error)!.message}</p>}
      <Button
        className="mt-auto w-full py-4 text-base"
        disabled={retry.isPending}
        onClick={() =>
          retry
            .mutateAsync(p.id)
            .then((n) => navigate({ to: '/coach/$id', params: { id: String(n.id) }, replace: true }))
            .catch(() => {})
        }
      >
        {retry.isPending ? t.coach.proposal.retrying : t.common.retry}
      </Button>
      {p.status === 'errore' && (
        <button
          type="button"
          className="py-1 text-center text-sm text-neutral-500"
          disabled={discard.isPending}
          onClick={() =>
            discard
              .mutateAsync(p.id)
              .then(() => navigate({ to: '/coach/chat', replace: true }))
              .catch(() => {})
          }
        >
          {t.coach.proposal.giveUp}
        </button>
      )}
    </div>
  )
}
