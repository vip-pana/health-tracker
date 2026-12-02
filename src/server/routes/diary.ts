import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { bodyWeights, diaryDays, diaryEntries, mealOptions, products } from '../db/schema'
import { activePlan, loadPlan } from '../plans'
import { nutritionInsights } from '../insights'
import { profileSnapshot } from '../profile'
import { targetFor, touchDay } from '../diary'
import { MEAL_SLOTS, macrosFor, weekdayOf, type DayType } from '../../shared/nutrition'
import { uid } from '../auth/user'
import { PROFILE_RANGES } from '../../shared/energy'

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const dateParam = z.object({ date: isoDate })
const idParam = z.object({ id: z.coerce.number().int().positive() })
const nonNeg = z.number().min(0)

const quickInput = z.object({
  kind: z.literal('quick'),
  label: z.string().trim().min(1),
  kcal: nonNeg,
  protein: nonNeg.default(0),
  carbs: nonNeg.default(0),
  fat: nonNeg.default(0),
  // Values from "Descrivi" (AI estimate).
  estimated: z.boolean().default(false),
})
const productInput = z.object({ kind: z.literal('product'), productId: z.number().int().positive(), quantity: z.number().positive() })

const entriesInput = z.object({
  mealSlot: z.enum(MEAL_SLOTS),
  // Set when the items come from "Mangiato" on a plan option.
  mealOptionId: z.number().int().positive().nullish(),
  items: z.array(z.discriminatedUnion('kind', [productInput, quickInput])).min(1),
})

const mineEntry = (id: number) => and(eq(diaryEntries.userId, uid()), eq(diaryEntries.id, id))

// The day's targets: the profile's (with any coach adjustment); extra training kcal go to carbs.
function dayTargets(dayType: DayType, date: string) {
  const { targets } = profileSnapshot()
  const kcal = targetFor(dayType, date)
  if (!targets || kcal === null) return null
  return { kcal, protein: targets.protein, carbs: Math.round(targets.carbs + (kcal - targets.kcalTarget) / 4), fat: targets.fat }
}

const entriesOf = (date: string) =>
  db
    .select({
      entry: diaryEntries,
      product: {
        baseUnit: products.baseUnit,
        packageSize: products.packageSize,
        pieceLabel: products.pieceLabel,
        pieceSize: products.pieceSize,
      },
    })
    .from(diaryEntries)
    .leftJoin(products, eq(products.id, diaryEntries.productId))
    .where(and(eq(diaryEntries.userId, uid()), eq(diaryEntries.date, date)))
    .orderBy(asc(diaryEntries.createdAt), asc(diaryEntries.id))
    .all()
    .map(({ entry, product }) => ({ ...entry, product: product?.baseUnit ? product : null }))

export const diaryRoutes = new Hono()
  // The last 4 weeks in three answers (weekends, meals off plan, protein), for Storico.
  .get('/insights', (c) => c.json(nutritionInsights()))
  // Per-day totals vs target for a date range (inclusive). Days with nothing logged are left out.
  .get('/history', zValidator('query', z.object({ from: isoDate, to: isoDate })), (c) => {
    const { from, to } = c.req.valid('query')
    const totals = db
      .select({
        date: diaryEntries.date,
        kcal: sql<number>`round(sum(${diaryEntries.kcal}), 1)`,
        protein: sql<number>`round(sum(${diaryEntries.protein}), 1)`,
        carbs: sql<number>`round(sum(${diaryEntries.carbs}), 1)`,
        fat: sql<number>`round(sum(${diaryEntries.fat}), 1)`,
      })
      .from(diaryEntries)
      .where(and(eq(diaryEntries.userId, uid()), gte(diaryEntries.date, from), lte(diaryEntries.date, to)))
      .groupBy(diaryEntries.date)
      .orderBy(asc(diaryEntries.date))
      .all()
    const days = new Map(
      db
        .select()
        .from(diaryDays)
        .where(and(eq(diaryDays.userId, uid()), gte(diaryDays.date, from), lte(diaryDays.date, to)))
        .all()
        .map((d) => [d.date, d]),
    )
    return c.json(
      totals.map((t) => {
        const day = days.get(t.date)
        const dayType: DayType = day?.dayType ?? 'normale'
        return { ...t, dayType, kcalTarget: day?.kcalTarget ?? targetFor(dayType, t.date) }
      }),
    )
  })
  // Everything the "Oggi" screen needs for one date.
  .get('/day/:date', zValidator('param', dateParam), (c) => {
    const { date } = c.req.valid('param')
    const day = db
      .select()
      .from(diaryDays)
      .where(and(eq(diaryDays.userId, uid()), eq(diaryDays.date, date)))
      .get()
    const dayType: DayType = day?.dayType ?? 'normale'
    const active = activePlan()
    const plan = active ? loadPlan(active.id) : null
    const weekday = weekdayOf(date)
    const suggestions = Object.fromEntries(
      MEAL_SLOTS.map((slot) => [slot, plan?.schedule.find((s) => s.weekday === weekday && s.mealSlot === slot)?.mealOptionId ?? null]),
    ) as Record<(typeof MEAL_SLOTS)[number], number | null>
    const weight = db
      .select({ weightKg: bodyWeights.weightKg, note: bodyWeights.note })
      .from(bodyWeights)
      .where(and(eq(bodyWeights.userId, uid()), eq(bodyWeights.date, date)))
      .get()

    return c.json({
      date,
      dayType,
      plan,
      target: dayTargets(dayType, date),
      suggestions,
      entries: entriesOf(date),
      skipped: day?.skippedSlots ?? [],
      weight: weight ?? null,
    })
  })
  .put('/day/:date/type', zValidator('param', dateParam), zValidator('json', z.object({ dayType: z.enum(['normale', 'allenamento']) })), (c) => {
    const { date } = c.req.valid('param')
    db.transaction((tx) => touchDay(tx, date, c.req.valid('json').dayType))
    return c.json({ ok: true })
  })
  // Mark a meal as skipped (or not) for the day.
  .put('/day/:date/skip', zValidator('param', dateParam), zValidator('json', z.object({ mealSlot: z.enum(MEAL_SLOTS), skipped: z.boolean() })), (c) => {
    const { date } = c.req.valid('param')
    const { mealSlot, skipped } = c.req.valid('json')
    const slots = db.transaction((tx) => {
      touchDay(tx, date)
      const mine = and(eq(diaryDays.userId, uid()), eq(diaryDays.date, date))
      const current = tx.select({ s: diaryDays.skippedSlots }).from(diaryDays).where(mine).get()?.s ?? []
      const next = MEAL_SLOTS.filter((s) => (s === mealSlot ? skipped : current.includes(s)))
      tx.update(diaryDays)
        .set({ skippedSlots: next, updatedAt: sql`(unixepoch())` })
        .where(mine)
        .run()
      return next
    })
    return c.json({ skipped: slots }, 200)
  })
  // Add one or more entries to a meal. Product entries snapshot macros.
  .post('/day/:date/entries', zValidator('param', dateParam), zValidator('json', entriesInput), (c) => {
    const { date } = c.req.valid('param')
    const { mealSlot, mealOptionId, items } = c.req.valid('json')
    const ids = [...new Set(items.flatMap((i) => (i.kind === 'product' ? [i.productId] : [])))]
    const found = ids.length
      ? db
          .select()
          .from(products)
          .where(and(eq(products.userId, uid()), inArray(products.id, ids)))
          .all()
      : []
    if (found.length !== ids.length) return c.json({ error: 'product_not_found' }, 400)
    // The option only links the entries to the plan; another user's id is treated as a missing one.
    if (
      mealOptionId &&
      !db
        .select({ id: mealOptions.id })
        .from(mealOptions)
        .where(and(eq(mealOptions.userId, uid()), eq(mealOptions.id, mealOptionId)))
        .get()
    )
      return c.json({ error: 'option_not_found' }, 400)
    const byId = new Map(found.map((p) => [p.id, p]))

    const created = db.transaction((tx) => {
      touchDay(tx, date)
      // Logging a meal un-skips it.
      const mine = and(eq(diaryDays.userId, uid()), eq(diaryDays.date, date))
      const skipped = tx.select({ s: diaryDays.skippedSlots }).from(diaryDays).where(mine).get()?.s ?? []
      if (skipped.includes(mealSlot))
        tx.update(diaryDays)
          .set({ skippedSlots: skipped.filter((s) => s !== mealSlot) })
          .where(mine)
          .run()
      return items.map((item) => {
        const base = { userId: uid(), date, mealSlot, mealOptionId: mealOptionId ?? null }
        if (item.kind === 'quick') {
          return tx
            .insert(diaryEntries)
            .values({ ...base, ...item })
            .returning()
            .get()
        }
        const p = byId.get(item.productId)!
        return tx
          .insert(diaryEntries)
          .values({ ...base, kind: 'product', productId: p.id, quantity: item.quantity, label: p.name, ...macrosFor(p, item.quantity) })
          .returning()
          .get()
      })
    })
    return c.json(created, 201)
  })
  // Product entries: change the quantity (macros scale from the snapshot).
  // Quick entries: change label and values.
  .put(
    '/entries/:id',
    zValidator('param', idParam),
    zValidator('json', z.union([z.object({ quantity: z.number().positive() }), quickInput.omit({ kind: true, estimated: true })])),
    (c) => {
      const { id } = c.req.valid('param')
      const input = c.req.valid('json')
      const entry = db.select().from(diaryEntries).where(mineEntry(id)).get()
      if (!entry) return c.json({ error: 'not_found' }, 404)

      const updated = db.transaction((tx) => {
        if (entry.kind === 'quick') {
          if (!('label' in input)) return null
          return tx
            .update(diaryEntries)
            .set({ ...input, updatedAt: sql`(unixepoch())` })
            .where(mineEntry(id))
            .returning()
            .get()
        }
        if (!('quantity' in input) || !entry.quantity) return null
        const k = input.quantity / entry.quantity
        const r = (n: number) => Math.round(n * k * 10) / 10
        touchDay(tx, entry.date)
        return tx
          .update(diaryEntries)
          .set({
            quantity: input.quantity,
            kcal: r(entry.kcal),
            protein: r(entry.protein),
            carbs: r(entry.carbs),
            fat: r(entry.fat),
            updatedAt: sql`(unixepoch())`,
          })
          .where(mineEntry(id))
          .returning()
          .get()
      })
      return updated ? c.json(updated, 200) : c.json({ error: 'invalid_update' }, 400)
    },
  )
  .delete('/entries/:id', zValidator('param', idParam), (c) => {
    const { id } = c.req.valid('param')
    const entry = db.select().from(diaryEntries).where(mineEntry(id)).get()
    if (!entry) return c.json({ error: 'not_found' }, 404)
    db.transaction((tx) => {
      tx.delete(diaryEntries).where(mineEntry(id)).run()
      touchDay(tx, entry.date)
    })
    return c.json({ ok: true }, 200)
  })

export const weightRoutes = new Hono()
  .get('/', zValidator('query', z.object({ from: isoDate, to: isoDate })), (c) => {
    const { from, to } = c.req.valid('query')
    return c.json(
      db
        .select({ date: bodyWeights.date, weightKg: bodyWeights.weightKg, note: bodyWeights.note })
        .from(bodyWeights)
        .where(and(eq(bodyWeights.userId, uid()), gte(bodyWeights.date, from), lte(bodyWeights.date, to)))
        .orderBy(asc(bodyWeights.date))
        .all(),
    )
  })
  // One weigh-in per day: a second one overwrites.
  .put(
    '/:date',
    zValidator('param', dateParam),
    zValidator('json', z.object({ weightKg: z.number().min(PROFILE_RANGES.weightKg[0]).max(PROFILE_RANGES.weightKg[1]), note: z.string().trim().nullish() })),
    (c) => {
      const { date } = c.req.valid('param')
      const { weightKg, note } = c.req.valid('json')
      const row = db
        .insert(bodyWeights)
        .values({ userId: uid(), date, weightKg, note: note || null })
        .onConflictDoUpdate({
          target: [bodyWeights.userId, bodyWeights.date],
          set: { weightKg, note: note || null, updatedAt: sql`(unixepoch())` },
        })
        .returning()
        .get()
      return c.json(row, 200)
    },
  )
  .delete('/:date', zValidator('param', dateParam), (c) => {
    db.delete(bodyWeights)
      .where(and(eq(bodyWeights.userId, uid()), eq(bodyWeights.date, c.req.valid('param').date)))
      .run()
    return c.json({ ok: true }, 200)
  })
