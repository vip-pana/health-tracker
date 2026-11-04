import { Sheet } from './Sheet'
import { useState, type FormEvent } from 'react'
import { SLOT_LABELS, sumMacros, type MealSlot, type OptionFit } from '@/shared/nutrition'
import { useAddEntries, useDeleteEntry, useSkipMeal, useUpdateEntry, type DiaryEntry } from '@/web/lib/diary'
import { buzz } from '@/web/lib/haptics'
import { parseDecimal } from '@/web/lib/num'
import { unitsFor } from '@/web/lib/units'
import type { PlanOption } from '@/web/lib/plans'
import { DescribeMeal } from './DescribeMeal'
import { ItemsEditor, rowFromProduct, rowMacros, rowsFromItems, rowsValid, type ItemRow } from './ItemsEditor'
import { ProductPicker } from './ProductPicker'
import { QuantityInput } from './QuantityInput'
import { Button, Field, Input, Macros, Segmented } from './ui'
import { ask } from '@/web/components/Confirm'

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
}

const scaled = (t: PlanOption['totals'], k: number) =>
  k === 1
    ? t
    : { kcal: t.kcal * k, protein: Math.round(t.protein * k * 10) / 10, carbs: Math.round(t.carbs * k * 10) / 10, fat: Math.round(t.fat * k * 10) / 10 }

// One meal of the day: what was eaten, the plan's options ranked by fit, and off-plan additions.
export function MealCard({ date, slot, entries, options, suggestedId, fits, now, skipped, scale }: Props) {
  const [open, setOpen] = useState(false)
  const [eating, setEating] = useState<PlanOption | null>(null)
  const [offPlan, setOffPlan] = useState(false)
  const [showOthers, setShowOthers] = useState(false)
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
  // Plan options already logged in this meal (entries keep the option they came from).
  const eatenIds = new Set(entries.map((e) => e.mealOptionId).filter((id) => id !== null))
  const eatenNames = options.filter((o) => eatenIds.has(o.id)).map((o) => o.name)
  // The row says what was eaten: the option's name rather than its ingredients, plus any off-plan food.
  const summary = [...eatenNames, ...entries.filter((e) => e.mealOptionId === null || !options.some((o) => o.id === e.mealOptionId)).map((e) => e.label)]
  const eat = (o: PlanOption) =>
    eatenIds.has(o.id)
      ? void ask(`"${o.name}" è già inserita in ${SLOT_LABELS[slot].toLowerCase()}. Inserirla un'altra volta?`, { confirmLabel: 'Sì, di nuovo' }).then(
          (ok) => ok && setEating(o),
        )
      : setEating(o)

  const close = () => {
    setOpen(false)
    setEating(null)
    setOffPlan(false)
    setShowOthers(false)
    setEditing(null)
  }

  // One compact row per meal (Oggi fits one screen); the meal itself opens in a sheet.
  return (
    <div className={now ? 'flex min-w-0 rounded-2xl bg-neutral-50 ring-1 ring-accent-600/60' : 'flex min-w-0 rounded-2xl bg-neutral-50'}>
      <button type="button" aria-haspopup="dialog" className="flex w-full min-w-0 items-center gap-3 px-3.5 py-2 text-left" onClick={() => setOpen(true)}>
        <span className="min-w-0 flex-1 short:flex short:items-baseline short:gap-2">
          <span
            className={
              skipped
                ? 'block shrink-0 font-display text-xl leading-none font-extrabold text-neutral-400 uppercase short:text-lg'
                : 'block shrink-0 font-display text-xl leading-none font-extrabold uppercase short:text-lg'
            }
          >
            {SLOT_LABELS[slot]}
            {now && <span className="ml-2 align-middle font-sans text-[10px] font-bold tracking-wider text-accent-700 short:hidden">ADESSO</span>}
          </span>
          <span className="mt-1 block truncate text-xs text-neutral-500 short:mt-0 short:min-w-0">
            {entries.length > 0 ? summary.join(', ') : skipped ? 'Saltato' : featured ? `Suggerita: ${featured.name}` : 'Niente in piano'}
          </span>
        </span>
        {entries.length > 0 ? (
          <span className="shrink-0 text-sm font-semibold">
            <span className="text-accent-700">✓</span> {Math.round(eaten.kcal)} kcal
          </span>
        ) : (
          featured && !skipped && <span className="shrink-0 text-xs text-neutral-500">{Math.round(featured.totals.kcal * k)} kcal</span>
        )}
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
      </button>

      {open && (
        <Sheet title={SLOT_LABELS[slot]} onClose={close}>
          <div className="space-y-2">
            {editing ? (
              <EditEntry key={editing.id} entry={editing} onClose={() => setEditing(null)} />
            ) : (
              <>
                {eatenNames.length > 0 && (
                  <p className="rounded-2xl bg-accent-50 px-3 py-2 text-sm text-accent-800 ring-1 ring-accent-200">
                    <span className="font-bold">✓ Inserita:</span> {eatenNames.join(', ')}
                  </p>
                )}
                {entries.length > 0 && (
                  <ul className="divide-y divide-neutral-200">
                    {entries.map((e) => (
                      <EntryRow key={e.id} entry={e} onEdit={() => setEditing(e)} />
                    ))}
                  </ul>
                )}

                {skipped ? (
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <p className="text-neutral-500">Saltato: le sue kcal vanno agli altri pasti.</p>
                    <button
                      type="button"
                      className="shrink-0 py-1 font-medium text-accent-700"
                      disabled={skip.isPending}
                      onClick={() => skip.mutate({ mealSlot: slot, skipped: false })}
                    >
                      Annulla
                    </button>
                  </div>
                ) : eating ? (
                  <EatOption date={date} slot={slot} option={eating} scale={k} onClose={() => setEating(null)} onDone={close} />
                ) : offPlan ? (
                  <OffPlan date={date} slot={slot} onClose={() => setOffPlan(false)} />
                ) : (
                  <>
                    {k > 1 && <p className="text-xs font-medium text-accent-700">Porzioni +{Math.round((k - 1) * 100)}%: recuperi quello che hai saltato</p>}
                    {featured && (
                      <OptionLine
                        option={featured}
                        scale={k}
                        fit={fitOf(featured.id)}
                        suggested={featured.id === suggestedId}
                        onEat={() => eat(featured)}
                        highlight
                      />
                    )}
                    <div className="flex items-center gap-4 text-sm">
                      {others.length > 0 && (
                        <button type="button" className="py-1 text-neutral-500" onClick={() => setShowOthers((v) => !v)}>
                          {showOthers ? '▾' : '▸'} {featured ? 'Altre' : 'Opzioni'} ({others.length})
                        </button>
                      )}
                      <span className="flex-1" />
                      {entries.length === 0 && (
                        <button
                          type="button"
                          className="py-1 font-medium text-neutral-500"
                          disabled={skip.isPending}
                          onClick={() => skip.mutate({ mealSlot: slot, skipped: true })}
                        >
                          Salto
                        </button>
                      )}
                      <button type="button" className="py-1 font-medium text-accent-700" onClick={() => setOffPlan(true)}>
                        + Fuori piano
                      </button>
                    </div>
                    {showOthers && (
                      <div className="space-y-2">
                        {others.map((o) => (
                          <OptionLine
                            key={o.id}
                            option={o}
                            scale={k}
                            fit={fitOf(o.id)}
                            suggested={o.id === suggestedId}
                            eaten={eatenIds.has(o.id)}
                            onEat={() => eat(o)}
                          />
                        ))}
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </Sheet>
      )}
    </div>
  )
}

function OptionLine({
  option,
  scale,
  fit,
  suggested,
  highlight,
  eaten,
  onEat,
}: {
  option: PlanOption
  scale: number
  fit: OptionFit | undefined
  suggested: boolean
  highlight?: boolean
  // Already logged in this meal: marked, and logging it again asks first.
  eaten?: boolean
  onEat: () => void
}) {
  return (
    <div
      className={
        eaten
          ? 'flex items-center gap-3 rounded-2xl bg-accent-50 p-3 ring-1 ring-accent-600/60'
          : fit?.exceeds
            ? 'flex items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 p-2.5'
            : highlight
              ? 'flex items-center gap-3 rounded-2xl bg-accent-50 p-3 ring-1 ring-accent-200'
              : 'flex items-center gap-3 rounded-2xl bg-neutral-100 p-3'
      }
    >
      <div className="min-w-0 flex-1">
        {(eaten || suggested || fit?.exceeds) && (
          <p className="text-xs">
            {eaten && <span className="mr-2 font-bold text-accent-700">✓ Già inserita</span>}
            {suggested && !eaten && <span className="mr-2 text-accent-700">Suggerita</span>}
            {fit?.exceeds && <span className="text-amber-700">Sfora il target</span>}
          </p>
        )}
        <p className="truncate text-sm font-medium">{option.name}</p>
        <Macros {...scaled(option.totals, scale)} />
        <p className="truncate text-xs text-neutral-400">{option.items.map((i) => i.name).join(', ') || 'vuota'}</p>
      </div>
      <Button variant={eaten ? 'secondary' : 'primary'} className="shrink-0 px-3.5! py-2! text-xs!" disabled={!option.items.length} onClick={onEat}>
        {eaten ? 'Di nuovo' : 'Mangiato'}
      </Button>
    </div>
  )
}

// Review the option's items (change quantities, drop or add products) before logging them.
// Once logged the whole sheet closes: the meal's row on Oggi shows the ✓ and the option's name.
function EatOption({
  date,
  slot,
  option,
  scale,
  onClose,
  onDone,
}: {
  date: string
  slot: MealSlot
  option: PlanOption
  scale: number
  onClose: () => void
  onDone: () => void
}) {
  // Catching up a skipped meal: quantities start scaled, rounded to 5 g/ml.
  const [rows, setRows] = useState<ItemRow[]>(() =>
    rowsFromItems(option.items.map((i) => ({ ...i, quantity: scale === 1 ? i.quantity : Math.round((i.quantity * scale) / 5) * 5 }))),
  )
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
      <div className="flex gap-2">
        <Button variant="secondary" onClick={onClose}>
          Annulla
        </Button>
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
          Conferma
        </Button>
      </div>
    </div>
  )
}

// Off-plan: an everyday food or a quick entry (name + kcal).
function OffPlan({ date, slot, onClose }: { date: string; slot: MealSlot; onClose: () => void }) {
  const [mode, setMode] = useState<'product' | 'describe' | 'quick'>('product')
  const [row, setRow] = useState<ItemRow | null>(null)
  const [quick, setQuick] = useState({ label: '', kcal: '', protein: '', carbs: '', fat: '' })
  const add = useAddEntries(date)

  const submitQuick = (e: FormEvent) => {
    e.preventDefault()
    const kcal = parseDecimal(quick.kcal)
    if (!quick.label.trim() || kcal === null) return
    add.mutate(
      {
        mealSlot: slot,
        items: [
          {
            kind: 'quick',
            label: quick.label.trim(),
            kcal,
            protein: parseDecimal(quick.protein) ?? 0,
            carbs: parseDecimal(quick.carbs) ?? 0,
            fat: parseDecimal(quick.fat) ?? 0,
          },
        ],
      },
      { onSuccess: onClose },
    )
  }
  const q = (k: keyof typeof quick) => ({
    value: quick[k],
    onChange: (e: { target: { value: string } }) => setQuick((p) => ({ ...p, [k]: e.target.value })),
  })

  return (
    <div className="space-y-3 rounded-2xl bg-neutral-100 p-3">
      <Segmented
        value={mode}
        options={[
          { value: 'product', label: 'Alimento' },
          { value: 'describe', label: 'Descrivi' },
          { value: 'quick', label: 'Veloce' },
        ]}
        onChange={setMode}
      />
      {/* A restaurant meal or anything without a label: the AI estimates it dish by dish. */}
      {mode === 'describe' ? (
        <DescribeMeal date={date} slot={slot} onClose={onClose} />
      ) : mode === 'product' ? (
        row ? (
          <div className="space-y-2">
            <p className="truncate text-sm font-medium">{row.name}</p>
            <Macros {...rowMacros(row)} />
            <div>
              <QuantityInput
                compact
                key={row.key}
                product={row}
                initial={row.quantity ? { amount: row.quantity, unit: 'base' } : undefined}
                onChange={(quantity) => setRow((r) => r && { ...r, quantity })}
              />
            </div>
          </div>
        ) : (
          <ProductPicker onPick={(p) => setRow(rowFromProduct(p))} placeholder="Cerca un alimento (pane, pollo, yogurt…)" />
        )
      ) : (
        <form id={`quick-${slot}`} onSubmit={submitQuick} className="space-y-2">
          <Field label="Cosa">
            <Input required placeholder="es. Pizza margherita fuori" {...q('label')} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Calorie (kcal)">
              <Input required inputMode="decimal" {...q('kcal')} />
            </Field>
            <Field label="Proteine (g)">
              <Input inputMode="decimal" {...q('protein')} />
            </Field>
            <Field label="Carboidrati (g)">
              <Input inputMode="decimal" {...q('carbs')} />
            </Field>
            <Field label="Grassi (g)">
              <Input inputMode="decimal" {...q('fat')} />
            </Field>
          </div>
        </form>
      )}
      {mode !== 'describe' && add.error && <p className="text-sm text-red-600">{add.error.message}</p>}
      {mode !== 'describe' && (
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onClose}>
            Annulla
          </Button>
          {mode === 'product' ? (
            <Button
              className="flex-1"
              disabled={!row || !rowsValid([row]) || add.isPending}
              onClick={() =>
                row && add.mutate({ mealSlot: slot, items: [{ kind: 'product', productId: row.productId, quantity: row.quantity! }] }, { onSuccess: onClose })
              }
            >
              Aggiungi
            </Button>
          ) : (
            <Button type="submit" form={`quick-${slot}`} className="flex-1" disabled={add.isPending}>
              Aggiungi
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

// A logged food: name and macros, then two 44 pt buttons (Modifica, ✕).
function EntryRow({ entry, onEdit }: { entry: DiaryEntry; onEdit: () => void }) {
  const remove = useDeleteEntry()

  return (
    <li className="flex items-center gap-2 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">
          {entry.estimated && (
            <span className="mr-1.5 rounded-full bg-neutral-200 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-600 uppercase">stima</span>
          )}
          {entry.label}
          {entry.kind === 'product' && entry.quantity !== null && (
            <span className="text-neutral-500">
              {' '}
              · {Math.round(entry.quantity)} {entry.product?.baseUnit ?? ''}
            </span>
          )}
        </p>
        <Macros {...entry} />
      </div>
      <button
        type="button"
        className="h-11 shrink-0 rounded-full bg-neutral-100 px-4 text-xs font-bold text-neutral-800 uppercase active:bg-neutral-200"
        onClick={onEdit}
      >
        Modifica
      </button>
      <button
        type="button"
        aria-label={`Togli ${entry.label}`}
        className="-mr-1 grid size-11 shrink-0 place-items-center rounded-full bg-neutral-100 text-base text-red-600 active:bg-neutral-200 disabled:opacity-40"
        disabled={remove.isPending}
        onClick={() => ask(`Togliere "${entry.label}"?`, { confirmLabel: 'Togli' }).then((ok) => void (ok && remove.mutate(entry.id)))}
      >
        ✕
      </button>
    </li>
  )
}

function EditEntry({ entry, onClose }: { entry: DiaryEntry; onClose: () => void }) {
  const update = useUpdateEntry()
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
      <p className="text-xs font-semibold tracking-wider text-neutral-500 uppercase">Modifica</p>
      {entry.kind === 'product' ? (
        <>
          <p className="text-base font-semibold text-neutral-900">{entry.label}</p>
          {/* With only g/ml there is no unit picker under the field: the unit goes in the label. */}
          <Field label={unitsFor(measured).length > 1 ? 'Quantità' : `Quantità (${measured.baseUnit})`}>
            <QuantityInput product={measured} initial={entry.quantity ? { amount: entry.quantity, unit: 'base' } : undefined} onChange={setQuantity} />
          </Field>
          {/* Macros follow the quantity: the entry's snapshot is linear in it. */}
          {preview && <Macros {...preview} />}
        </>
      ) : (
        <>
          <Field label="Nome">
            <Input {...q('label')} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Calorie (kcal)">
              <Input inputMode="decimal" {...q('kcal')} />
            </Field>
            <Field label="Proteine (g)">
              <Input inputMode="decimal" {...q('protein')} />
            </Field>
            <Field label="Carboidrati (g)">
              <Input inputMode="decimal" {...q('carbs')} />
            </Field>
            <Field label="Grassi (g)">
              <Input inputMode="decimal" {...q('fat')} />
            </Field>
          </div>
        </>
      )}
      {update.error && <p className="text-sm text-red-600">{update.error.message}</p>}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>
          Annulla
        </Button>
        {/* A real submit: "Invio" on the keyboard saves too. */}
        <Button type="submit" className="flex-1" disabled={update.isPending}>
          Salva
        </Button>
      </div>
    </form>
  )
}
