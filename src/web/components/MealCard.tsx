import { Sheet } from './Sheet'
import { useState } from 'react'
import { sumMacros, type MealSlot, type OptionFit } from '@/shared/nutrition'
import { useAddEntries, useDeleteEntry, useSkipMeal, useUpdateEntry, type DiaryEntry } from '@/web/lib/diary'
import { buzz } from '@/web/lib/haptics'
import { parseDecimal } from '@/web/lib/num'
import { unitsFor } from '@/web/lib/units'
import type { PlanOption } from '@/web/lib/plans'
import { DescribeMeal } from './DescribeMeal'
import { FoodsLine, scaleQty } from './OptionItems'
import { Chevron as AccordionChevron } from './Prep'
import { ItemsEditor, rowMacros, rowsFromItems, rowsValid, type ItemRow } from './ItemsEditor'
import { QuantityInput } from './QuantityInput'
import { Button, Field, Input, Macros } from './ui'
import { ask } from '@/web/components/Confirm'
import { t } from '@/web/lib/i18n'

type Props = {
  date: string
  slot: MealSlot
  entries: DiaryEntry[]
  options: PlanOption[]
  suggestedId: number | null
  // Present only while the slot is still open (nothing eaten yet).
  fits: OptionFit[] | undefined
  // The meal of the current hour: marked "adesso" in the list (it no longer opens by itself).
  now: boolean
  // Skipped today ("Salto").
  skipped: boolean
  // >1 when other meals were skipped: plan portions grow by this factor (see catchUpFactor).
  scale: number
  // The meal being logged now (today's meal of the hour): open on the page with each food, the others
  // compact rows. Off today no meal is open, and the compact rows name their foods instead of counting them.
  focus?: boolean
  // Today: compact rows count the foods ("3 alimenti"); another day they list them.
  today?: boolean
}

// One meal of the day: what was eaten, the plan's options ranked by fit, and off-plan additions.
export function MealCard({ date, slot, entries, options, suggestedId, fits, now, skipped, scale, focus, today }: Props) {
  const [open, setOpen] = useState(false)
  const [eating, setEating] = useState<PlanOption | null>(null)
  // What the sheet shows: the meal, the ways to add to it (plan options + "Descrivi"), the AI description.
  // Off plan there is only "Descrivi cosa hai mangiato" (the product search was dropped on 2026-12-03:
  // meals are always described), so "+ Fuori piano" opens it straight away.
  const [view, setView] = useState<'main' | 'add' | 'describe'>('main')
  // Where "Descrivi" goes back to: the page that opened it.
  const [via, setVia] = useState<'main' | 'add'>('add')
  // A logged food being changed: it takes the whole sheet (no inline form pushing the list around).
  const [editing, setEditing] = useState<DiaryEntry | null>(null)
  const eaten = sumMacros(entries)
  const skip = useSkipMeal(date)
  const k = entries.length ? 1 : scale

  // Open slot: suggested option first, then the others by fit. Closed slot: plan order.
  const fitOf = (id: number) => fits?.find((f) => f.id === id)
  const ordered = fits ? fits.map((f) => options.find((o) => o.id === f.id)!).filter(Boolean) : options
  const featured = entries.length ? null : (options.find((o) => o.id === suggestedId) ?? ordered[0] ?? null)
  const others = ordered.filter((o) => o.id !== featured?.id)
  // Adding to a meal: the suggested option first, then the others by fit.
  const suggestedFirst = [...options.filter((o) => o.id === suggestedId), ...ordered.filter((o) => o.id !== suggestedId)]
  // Plan options already logged in this meal (entries keep the option they came from).
  const eatenIds = new Set(entries.map((e) => e.mealOptionId).filter((id) => id !== null))
  // The option's name only while its foods are the ones eaten: once a food is swapped, added or
  // removed (before logging or later), the name would lie ("…e arancia" with an apple), so the foods are listed.
  const eatenNames = options
    .filter((o) => eatenIds.has(o.id))
    .map((o) => {
      const mine = entries.filter((e) => e.mealOptionId === o.id)
      const planned = new Set(o.items.map((i) => i.productId))
      const ate = new Set(mine.map((e) => e.productId))
      const same = planned.size === ate.size && [...planned].every((id) => ate.has(id))
      return same ? o.name : mine.map((e) => e.label).join(', ')
    })
  // The row says what was eaten: the option's name rather than its ingredients, plus any off-plan food.
  const summary = [...eatenNames, ...entries.filter((e) => e.mealOptionId === null || !options.some((o) => o.id === e.mealOptionId)).map((e) => e.label)]
  const eat = (o: PlanOption) =>
    eatenIds.has(o.id)
      ? void ask(t.nutrition.meal.alreadyLoggedAsk(o.name, slot), { confirmLabel: t.nutrition.meal.alreadyLoggedConfirm }).then((ok) => ok && setEating(o))
      : setEating(o)

  const close = () => {
    setOpen(false)
    setEating(null)
    setView('main')
    setEditing(null)
  }

  // The plan's option, ready to log: the sheet opens on its review.
  const eatFeatured = () => {
    if (!featured) return
    setOpen(true)
    eat(featured)
  }

  // Oggi is one screen: compact rows, and the meal of now open with each food; the meal itself opens in a sheet.
  // Back one step: from the add page to the meal, from "Descrivi" to the page that opened it.
  const back = (to: 'main' | 'add') => (
    <button type="button" className="hit -mt-1 text-sm font-semibold text-neutral-500" onClick={() => setView(to)}>
      ‹ {to === 'main' ? t.labels.slots[slot] : t.common.back}
    </button>
  )
  const addChoices = (
    <AddChoices
      options={suggestedFirst}
      suggestedId={suggestedId}
      scale={k}
      fitOf={fitOf}
      eatenIds={eatenIds}
      onEat={eat}
      onDescribe={() => {
        setVia('add')
        setView('describe')
      }}
    />
  )

  /*
    The meal's sheet. Logged: the meal's total, each food with its quantity and kcal (a tap opens it to
    change or remove), "+ Aggiungi a …". Still to eat: the suggested option with "Mangiato", the other
    options as rows, then "Fuori piano" and "Salto". Adding: the plan's options (suggested first), then
    off plan "Descrivi" (the AI estimate); "+ Fuori piano" opens "Descrivi" directly. One primary button per screen; deleting only inside a food.
  */
  const sheet = (
    <>
      {open && (
        <Sheet title={view === 'main' || editing || eating ? t.labels.slots[slot] : t.nutrition.meal.addTo(slot)} onClose={close}>
          <div className="space-y-3">
            {editing ? (
              <EditEntry key={editing.id} entry={editing} slot={slot} onClose={() => setEditing(null)} />
            ) : eating ? (
              <EatOption date={date} slot={slot} option={eating} scale={k} onDone={close} />
            ) : view === 'describe' ? (
              <>
                {back(via)}
                <OffPlan date={date} slot={slot} onClose={close} />
              </>
            ) : view === 'add' ? (
              <>
                {back('main')}
                {addChoices}
              </>
            ) : entries.length > 0 ? (
              <>
                <p className="-mt-2">
                  <Macros {...eaten} />
                </p>
                <ul className="divide-y divide-neutral-200">
                  {entries.map((e) => (
                    <li key={e.id}>
                      <button type="button" className="flex w-full items-center gap-3 py-3 text-left" onClick={() => setEditing(e)}>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] text-neutral-900">
                            {e.estimated && (
                              <span className="mr-1.5 rounded-full bg-neutral-200 px-1.5 py-0.5 align-middle text-[10px] font-semibold text-neutral-600 uppercase">
                                {t.nutrition.meal.estimate}
                              </span>
                            )}
                            {e.label}
                          </span>
                          {entryQty(e) && <span className="block text-xs text-neutral-500">{entryQty(e)}</span>}
                        </span>
                        <span className="shrink-0 font-semibold text-neutral-700 tabular-nums">{Math.round(e.kcal)}</span>
                        <Chevron />
                      </button>
                    </li>
                  ))}
                </ul>
                <Button variant="secondary" className="w-full" onClick={() => setView('add')}>
                  + {t.nutrition.meal.addTo(slot)}
                </Button>
              </>
            ) : skipped ? (
              <div className="flex items-center justify-between gap-3 text-sm">
                <p className="text-neutral-500">{t.nutrition.meal.skippedHint}</p>
                <button
                  type="button"
                  className="hit shrink-0 font-semibold text-accent-700"
                  disabled={skip.isPending}
                  onClick={() => skip.mutate({ mealSlot: slot, skipped: false })}
                >
                  {t.nutrition.meal.restore}
                </button>
              </div>
            ) : featured ? (
              <>
                {k > 1 && <p className="text-xs font-medium text-accent-700">{t.nutrition.meal.catchUp(Math.round((k - 1) * 100))}</p>}
                <div className="space-y-1.5 rounded-2xl bg-accent-50 p-3.5 ring-1 ring-accent-200">
                  <p className="flex gap-2 text-[10px] font-bold tracking-wider text-accent-700 uppercase">
                    {featured.id === suggestedId ? t.nutrition.meal.suggested : t.nutrition.meal.options}
                    {fitOf(featured.id)?.exceeds && <span className="text-amber-700">{t.nutrition.meal.exceeds}</span>}
                  </p>
                  <p className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 font-semibold text-neutral-900">{featured.name}</span>
                    <span className="shrink-0 font-display text-lg leading-none font-extrabold tabular-nums">
                      {Math.round(featured.totals.kcal * k)} <span className="font-sans text-xs font-medium text-neutral-500">kcal</span>
                    </span>
                  </p>
                  <FoodsLine items={featured.items} scale={k} />
                  <Button className="mt-1 w-full" disabled={!featured.items.length} onClick={() => eat(featured)}>
                    {t.nutrition.meal.ate} ✓
                  </Button>
                </div>
                {/* One alternative shows as it is; more close in an accordion. */}
                {others.length === 1 ? (
                  <>
                    <p className="pt-1 text-[11px] font-bold tracking-wider text-neutral-500 uppercase">{t.nutrition.meal.otherOptions}</p>
                    {others.map((o) => (
                      <OptionRow key={o.id} option={o} scale={k} fit={fitOf(o.id)} onEat={() => eat(o)} />
                    ))}
                  </>
                ) : (
                  others.length > 1 && <OtherOptions options={others} scale={k} fitOf={fitOf} onEat={eat} />
                )}
                <div className="flex items-center justify-between gap-3 pt-1 text-sm">
                  {/* Off plan is only "Descrivi": straight to it. */}
                  <button
                    type="button"
                    className="hit font-semibold text-accent-700"
                    onClick={() => {
                      setVia('main')
                      setView('describe')
                    }}
                  >
                    {t.nutrition.meal.offPlan}
                  </button>
                  <button
                    type="button"
                    className="hit font-semibold text-neutral-500"
                    disabled={skip.isPending}
                    onClick={() => skip.mutate({ mealSlot: slot, skipped: true })}
                  >
                    {t.nutrition.meal.skipMeal}
                  </button>
                </div>
              </>
            ) : (
              addChoices
            )}
          </div>
        </Sheet>
      )}
    </>
  )

  if (focus)
    return (
      <FocusMeal
        slot={slot}
        entries={entries}
        kcal={eaten.kcal}
        skipped={skipped}
        featured={featured}
        scale={k}
        restoring={skip.isPending}
        onOpen={() => setOpen(true)}
        onAdd={() => {
          setOpen(true)
          setView('add')
        }}
        onEat={eatFeatured}
        onRestore={() => skip.mutate({ mealSlot: slot, skipped: false })}
      >
        {sheet}
      </FocusMeal>
    )
  return (
    <MealRow
      title={t.labels.slots[slot]}
      state={entries.length > 0 ? 'eaten' : skipped ? 'skipped' : 'open'}
      mark={now ? t.nutrition.meal.now : undefined}
      detail={
        entries.length > 0
          ? today
            ? t.nutrition.meal.foods(entries.length)
            : summary.join(', ')
          : skipped
            ? t.nutrition.meal.skipped
            : featured
              ? t.nutrition.meal.suggestedName(featured.name)
              : t.nutrition.meal.nothingPlanned
      }
      kcal={entries.length > 0 ? eaten.kcal : featured && !skipped ? featured.totals.kcal * k : null}
      planned={entries.length === 0}
      onClick={() => setOpen(true)}
    >
      {sheet}
    </MealRow>
  )
}

const Chevron = () => (
  <svg
    aria-hidden
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="size-5 shrink-0 text-neutral-400"
  >
    <path d="m9 6 6 6-6 6" />
  </svg>
)

/*
  A meal in one line: whether it is done (✓ eaten, – skipped, an empty ring still to eat), its name, a
  short detail (how many foods today, the foods another day, what the plan suggests), its kcal (grey when
  only planned) and the chevron; a tap opens the meal's sheet (`children`).
*/
function MealRow({
  title,
  state,
  mark,
  detail,
  kcal,
  planned,
  onClick,
  children,
}: {
  title: string
  state: 'eaten' | 'skipped' | 'open'
  mark?: string
  detail: string
  kcal: number | null
  planned: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <div className="shrink-0 transition-transform duration-100 has-[>button:active]:scale-[0.98]">
      <button
        type="button"
        aria-haspopup="dialog"
        className="flex min-h-11 w-full items-center gap-3 rounded-2xl bg-neutral-50 px-3.5 py-2 text-left short:min-h-10 short:py-1.5"
        onClick={onClick}
      >
        <span
          aria-hidden
          className={
            state === 'eaten'
              ? 'grid size-6 shrink-0 place-items-center rounded-full bg-accent-600/15 text-xs font-bold text-accent-700'
              : state === 'skipped'
                ? 'grid size-6 shrink-0 place-items-center rounded-full bg-neutral-100 text-xs font-bold text-neutral-400'
                : 'size-6 shrink-0 rounded-full border-2 border-neutral-300'
          }
        >
          {state === 'eaten' ? '✓' : state === 'skipped' ? '–' : null}
        </span>
        <span className={`shrink-0 font-display text-lg leading-none font-extrabold uppercase ${state === 'skipped' ? 'text-neutral-400' : ''}`}>{title}</span>
        {mark && <span className="shrink-0 text-[10px] font-bold tracking-wider text-accent-700 uppercase">{mark}</span>}
        <span className="line-clamp-2 min-w-0 flex-1 text-xs text-neutral-500">{detail}</span>
        {kcal !== null && (
          <span className={`shrink-0 font-display text-base leading-none font-extrabold tabular-nums ${planned ? 'text-neutral-400' : ''}`}>
            {Math.round(kcal)} <span className="font-sans text-[11px] font-medium text-neutral-500">kcal</span>
          </span>
        )}
        <Chevron />
      </button>
      {children}
    </div>
  )
}

/*
  The meal of now, open on the page like the set to do in a workout: its name and kcal, then each food
  eaten with its kcal (the list scrolls inside when long, the page does not; adding is in the sheet); still to
  eat, the plan's suggestion with its foods and "Mangiato" (which opens the review of the portions);
  skipped, why and "Ripristina". The header and "Altro" open the meal's sheet (`children`).
*/
function FocusMeal({
  slot,
  entries,
  kcal,
  skipped,
  featured,
  scale,
  restoring,
  onOpen,
  onAdd,
  onEat,
  onRestore,
  children,
}: {
  slot: MealSlot
  entries: DiaryEntry[]
  kcal: number
  skipped: boolean
  featured: PlanOption | null
  scale: number
  restoring: boolean
  onOpen: () => void
  onAdd: () => void
  onEat: () => void
  onRestore: () => void
  children: React.ReactNode
}) {
  return (
    <div className="flex min-h-28 flex-1 flex-col gap-2 rounded-2xl bg-neutral-50 p-3.5 ring-1 ring-accent-600/60 short:gap-1.5 short:p-3">
      <div className="flex shrink-0 items-center gap-2">
        <button type="button" aria-haspopup="dialog" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={onOpen}>
          <span className={`font-display text-xl leading-none font-extrabold uppercase ${skipped ? 'text-neutral-400' : ''}`}>{t.labels.slots[slot]}</span>
          <span className="text-[10px] font-bold tracking-wider text-accent-700 uppercase">{t.nutrition.meal.now}</span>
          <span className="flex-1" />
          {entries.length > 0 && (
            <span className="font-display text-xl leading-none font-extrabold tabular-nums">
              {Math.round(kcal)} <span className="font-sans text-xs font-medium text-neutral-500">kcal</span>
            </span>
          )}
        </button>
        <Chevron />
      </div>

      {entries.length > 0 ? (
        <>
          <ul className="min-h-0 flex-1 divide-y divide-neutral-200 overflow-y-auto">
            {entries.map((e) => (
              <li key={e.id} className="flex items-baseline justify-between gap-3 py-[3px] text-sm">
                <span className="min-w-0 text-neutral-800">
                  {e.label}
                  {e.kind === 'product' && e.quantity !== null && (
                    <span className="text-neutral-400">
                      {' '}
                      · {Math.round(e.quantity)} {e.product?.baseUnit ?? ''}
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-semibold text-neutral-600 tabular-nums">{Math.round(e.kcal)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : skipped ? (
        <div className="flex flex-1 items-center justify-between gap-3 text-sm">
          <p className="text-neutral-500">{t.nutrition.meal.skippedHint}</p>
          <button type="button" className="hit shrink-0 font-semibold text-accent-700" disabled={restoring} onClick={onRestore}>
            {t.nutrition.meal.restore}
          </button>
        </div>
      ) : featured ? (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <p className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 text-sm font-semibold text-neutral-900">
                <span className="mr-1.5 text-[10px] font-bold tracking-wider text-neutral-500 uppercase">{t.nutrition.meal.suggested}</span>
                {featured.name}
              </span>
              <span className="shrink-0 text-sm font-semibold text-neutral-600 tabular-nums">{Math.round(featured.totals.kcal * scale)} kcal</span>
            </p>
            {/* The foods on lines that wrap, not one per line: all of them fit above the button. */}
            <FoodsLine items={featured.items} scale={scale} />
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <Button className="flex-1 py-2.5" disabled={!featured.items.length} onClick={onEat}>
              {t.nutrition.meal.ate} ✓
            </Button>
            <button type="button" className="hit shrink-0 px-2 text-sm font-semibold text-neutral-600" onClick={onOpen}>
              {t.nutrition.meal.otherChoice}
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-1 items-center justify-between gap-3 text-sm">
          <p className="text-neutral-500">{t.nutrition.meal.nothingPlanned}</p>
          <button type="button" className="hit shrink-0 font-semibold text-accent-700" onClick={onAdd}>
            {t.nutrition.meal.add}
          </button>
        </div>
      )}
      {children}
    </div>
  )
}

// A plan option as a row: its name (with "Suggerita" / "Già inserita" / "Sfora il target"), its foods and
// kcal; a tap opens the review of the portions (EatOption).
// The open meal's other options, closed by default (one line with their count and names): the list opens on tap,
// each option on one short line (its full quantities show when it's tapped).
function OtherOptions({
  options,
  scale,
  fitOf,
  onEat,
}: {
  options: PlanOption[]
  scale: number
  fitOf: (id: number) => OptionFit | undefined
  onEat: (o: PlanOption) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-2xl bg-neutral-50 ring-1 ring-neutral-200">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="block w-full px-3.5 py-3 text-left">
        <span className="flex items-center gap-2">
          <span className="text-[11px] font-bold tracking-wider text-neutral-500 uppercase">{t.nutrition.meal.otherOptions}</span>
          <span className="rounded-full bg-neutral-200 px-1.5 text-[11px] font-bold text-neutral-700 tabular-nums">{options.length}</span>
          <span className="ml-auto">
            <AccordionChevron open={open} />
          </span>
        </span>
        {!open && <span className="mt-1 block truncate text-xs text-neutral-500">{options.map((o) => o.name).join(' · ')}</span>}
      </button>
      {open && (
        <ul className="animate-[fade-in_200ms_ease] divide-y divide-neutral-200 border-t border-neutral-200 px-3.5">
          {options.map((o) => (
            <li key={o.id}>
              <OptionRow option={o} scale={scale} fit={fitOf(o.id)} compact onEat={() => onEat(o)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function OptionRow({
  option,
  scale,
  fit,
  suggested,
  eaten,
  compact,
  onEat,
}: {
  option: PlanOption
  scale: number
  fit: OptionFit | undefined
  suggested?: boolean
  eaten?: boolean
  compact?: boolean
  onEat: () => void
}) {
  return (
    <button type="button" disabled={!option.items.length} className="flex w-full items-center gap-3 py-3 text-left" onClick={onEat}>
      <span className="min-w-0 flex-1 space-y-0.5">
        {(suggested || eaten || fit?.exceeds) && (
          <span className="flex gap-2 text-[10px] font-bold tracking-wider uppercase">
            {eaten ? (
              <span className="text-accent-700">✓ {t.nutrition.meal.alreadyLogged}</span>
            ) : (
              suggested && <span className="text-accent-700">{t.nutrition.meal.suggested}</span>
            )}
            {fit?.exceeds && <span className="text-amber-700">{t.nutrition.meal.exceeds}</span>}
          </span>
        )}
        <span className="block font-semibold text-neutral-900">{option.name}</span>
        <FoodsLine items={option.items} scale={scale} oneLine={compact} />
      </span>
      <span className="shrink-0 font-display text-lg leading-none font-extrabold tabular-nums">
        {Math.round(option.totals.kcal * scale)} <span className="font-sans text-xs font-medium text-neutral-500">kcal</span>
      </span>
      <Chevron />
    </button>
  )
}

// The ways to add to a meal: the plan's options, then off plan "Descrivi" (AI).
function AddChoices({
  options,
  suggestedId,
  scale,
  fitOf,
  eatenIds,
  onEat,
  onDescribe,
}: {
  options: PlanOption[]
  suggestedId: number | null
  scale: number
  fitOf: (id: number) => OptionFit | undefined
  eatenIds: Set<number | null>
  onEat: (o: PlanOption) => void
  onDescribe: () => void
}) {
  const label = 'text-[11px] font-bold tracking-wider text-neutral-500 uppercase'
  const action = (icon: string, title: string, hint: string, onClick: () => void) => (
    <button type="button" className="flex w-full items-center gap-3 py-3 text-left" onClick={onClick}>
      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-xl bg-neutral-100 text-base text-neutral-600">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-neutral-900">{title}</span>
        <span className="block text-xs text-neutral-500">{hint}</span>
      </span>
      <Chevron />
    </button>
  )
  return (
    <div className="space-y-1">
      {options.length > 0 && (
        <>
          <p className={label}>{t.nutrition.meal.fromPlan}</p>
          <ul className="divide-y divide-neutral-200">
            {options.map((o) => (
              <li key={o.id}>
                <OptionRow option={o} scale={scale} fit={fitOf(o.id)} suggested={o.id === suggestedId} eaten={eatenIds.has(o.id)} onEat={() => onEat(o)} />
              </li>
            ))}
          </ul>
        </>
      )}
      <p className={`${label} pt-2`}>{t.nutrition.meal.offPlanTitle}</p>
      <ul className="divide-y divide-neutral-200">
        <li>{action('✦', t.nutrition.meal.describe, t.nutrition.meal.describeHint, onDescribe)}</li>
      </ul>
    </div>
  )
}

// A logged food's quantity in words: "2 uova · 100 g" for whole pieces, else "100 g"; nothing for a quick entry.
function entryQty(e: DiaryEntry) {
  if (e.kind !== 'product' || e.quantity === null) return null
  const unit = e.product?.baseUnit ?? ''
  const base = `${Math.round(e.quantity)} ${unit}`.trim()
  const size = e.product?.pieceSize
  if (!size) return base
  const pieces = e.quantity / size
  return Number.isInteger(pieces) ? `${pieces} ${e.product?.pieceLabel || t.nutrition.pieceShort} · ${base}` : base
}

// Review the option's items (change quantities, drop or add products) before logging them.
// Once logged the whole sheet closes: the meal's row on Oggi shows the ✓ and the option's name.
function EatOption({ date, slot, option, scale, onDone }: { date: string; slot: MealSlot; option: PlanOption; scale: number; onDone: () => void }) {
  // Catching up a skipped meal: quantities start scaled, rounded to 5 g/ml.
  const [rows, setRows] = useState<ItemRow[]>(() => rowsFromItems(option.items.map((i) => ({ ...i, quantity: scaleQty(i.quantity, scale) }))))
  const add = useAddEntries(date)
  const totals = sumMacros(rows.map(rowMacros))

  return (
    <div className="space-y-3 rounded-2xl bg-neutral-100 p-3">
      <div>
        <p className="font-medium">{option.name}</p>
        <Macros {...totals} />
      </div>
      <ItemsEditor rows={rows} onChange={setRows} />
      {add.error && <p className="text-sm text-red-600">{add.error.message}</p>}
      <div className="flex gap-2 pt-3">
        <Button
          className="flex-1"
          disabled={!rowsValid(rows) || add.isPending}
          onClick={() =>
            add.mutate(
              {
                mealSlot: slot,
                mealOptionId: option.id,
                items: rows.map((r) => ({ kind: 'product' as const, productId: r.productId, quantity: r.quantity! })),
              },
              {
                onSuccess: () => {
                  buzz(15)
                  onDone()
                },
              },
            )
          }
        >
          {t.common.confirm}
        </Button>
      </div>
    </div>
  )
}

// Off-plan: only "Descrivi" — write what you ate and the AI estimates it dish by dish.
function OffPlan({ date, slot, onClose }: { date: string; slot: MealSlot; onClose: () => void }) {
  return (
    <div className="rounded-2xl bg-neutral-100 p-3">
      <DescribeMeal date={date} slot={slot} onClose={onClose} />
    </div>
  )
}

/*
  A logged food, opened from its row: the quantity (or, for a quick entry, its name and values), the
  macros it makes in boxes, "Salva", and "Togli da …" at the bottom: the one place a food is removed.
*/
function EditEntry({ entry, slot, onClose }: { entry: DiaryEntry; slot: MealSlot; onClose: () => void }) {
  const update = useUpdateEntry()
  const remove = useDeleteEntry()
  const [quantity, setQuantity] = useState<number | null>(entry.quantity)
  const [quick, setQuick] = useState({
    label: entry.label,
    kcal: String(entry.kcal),
    protein: String(entry.protein),
    carbs: String(entry.carbs),
    fat: String(entry.fat),
  })

  const save = () => {
    if (entry.kind === 'product') {
      if (quantity && quantity > 0) update.mutate({ id: entry.id, json: { quantity } }, { onSuccess: onClose })
      return
    }
    const kcal = parseDecimal(quick.kcal)
    if (!quick.label.trim() || kcal === null) return
    update.mutate(
      {
        id: entry.id,
        json: {
          label: quick.label.trim(),
          kcal,
          protein: parseDecimal(quick.protein) ?? 0,
          carbs: parseDecimal(quick.carbs) ?? 0,
          fat: parseDecimal(quick.fat) ?? 0,
        },
      },
      { onSuccess: onClose },
    )
  }
  const measured = entry.product ?? { baseUnit: 'g' as const, packageSize: null, pieceLabel: null, pieceSize: null }
  const ratio = entry.quantity && quantity && quantity > 0 ? quantity / entry.quantity : null
  const preview = ratio && {
    kcal: Math.round(entry.kcal * ratio),
    protein: Math.round(entry.protein * ratio * 10) / 10,
    carbs: Math.round(entry.carbs * ratio * 10) / 10,
    fat: Math.round(entry.fat * ratio * 10) / 10,
  }
  const q = (k: keyof typeof quick) => ({
    value: quick[k],
    onChange: (e: { target: { value: string } }) => setQuick((p) => ({ ...p, [k]: e.target.value })),
  })

  return (
    // No autofocus: the keyboard opens only when a field is tapped, so the sheet stays put.
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      {entry.kind === 'product' ? (
        <>
          <p className="text-base font-semibold text-neutral-900">{entry.label}</p>
          {/* With only g/ml there is no unit picker under the field: the unit goes in the label. */}
          <Field label={unitsFor(measured).length > 1 ? t.nutrition.quantity : t.nutrition.quantityIn(measured.baseUnit)}>
            <QuantityInput product={measured} initial={entry.quantity ? { amount: entry.quantity, unit: 'base' } : undefined} onChange={setQuantity} />
          </Field>
          {/* Macros follow the quantity: the entry's snapshot is linear in it. */}
          <MacroBoxes {...(preview || entry)} />
        </>
      ) : (
        <>
          <Field label={t.nutrition.name}>
            <Input {...q('label')} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t.nutrition.meal.fields.kcal}>
              <Input inputMode="decimal" {...q('kcal')} />
            </Field>
            <Field label={t.nutrition.meal.fields.protein}>
              <Input inputMode="decimal" {...q('protein')} />
            </Field>
            <Field label={t.nutrition.meal.fields.carbs}>
              <Input inputMode="decimal" {...q('carbs')} />
            </Field>
            <Field label={t.nutrition.meal.fields.fat}>
              <Input inputMode="decimal" {...q('fat')} />
            </Field>
          </div>
        </>
      )}
      {update.error && <p className="text-sm text-red-600">{update.error.message}</p>}
      {/* A real submit: "Invio" on the keyboard saves too. */}
      <Button type="submit" className="w-full" disabled={update.isPending}>
        {t.common.save}
      </Button>
      <button
        type="button"
        className="hit w-full py-1 text-center text-sm font-semibold text-red-600 disabled:opacity-40"
        disabled={remove.isPending}
        onClick={() =>
          ask(t.nutrition.removeAsk(entry.label), { confirmLabel: t.nutrition.remove }).then(
            (ok) => void (ok && remove.mutate(entry.id, { onSuccess: onClose })),
          )
        }
      >
        {t.nutrition.meal.removeFrom(slot)}
      </button>
    </form>
  )
}

// Kcal and macros of a food in four boxes, big numbers as in the rest of the app.
function MacroBoxes({ kcal, protein, carbs, fat }: { kcal: number; protein: number; carbs: number; fat: number }) {
  const box = (value: number, label: string) => (
    <div className="rounded-2xl bg-neutral-100 py-2 text-center">
      <p className="font-display text-2xl leading-none font-extrabold tabular-nums">{Math.round(value)}</p>
      <p className="mt-0.5 text-[11px] text-neutral-500">{label}</p>
    </div>
  )
  return (
    <div className="grid grid-cols-4 gap-1.5">
      {box(kcal, 'kcal')}
      {box(protein, t.nutrition.macros.protein)}
      {box(carbs, t.nutrition.macros.carbs)}
      {box(fat, t.nutrition.macros.fat)}
    </div>
  )
}
