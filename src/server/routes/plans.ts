import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { mealOptionItems, mealOptions, planSchedule, plans, products } from '../db/schema'
import { FOOD_BY_NAME, byAisle } from '../coach/foods'
import { shoppingList } from '../../shared/shopping'
import { activatePlan, loadPlan } from '../plans'
import { MEAL_SLOTS, dailyRange } from '../../shared/nutrition'
import { uid } from '../auth/user'
import { serverToday } from '../profile'
import { locale } from '../i18n'

// A plan is the menu (options and weekly suggestions); the targets come from the profile.
// `weeks`: how long to follow it (null = no end); left out, it stays as it is.
const planInput = z.object({ name: z.string().trim().min(1), weeks: z.number().int().min(1).max(52).nullish() })

const optionInput = z.object({ mealSlot: z.enum(MEAL_SLOTS), name: z.string().trim().min(1) })
const itemsInput = z.object({
  items: z.array(z.object({ productId: z.number().int().positive(), quantity: z.number().positive() })),
})
const cellInput = z.object({
  weekday: z.number().int().min(1).max(7),
  mealSlot: z.enum(MEAL_SLOTS),
  mealOptionId: z.number().int().positive().nullable(),
})

const idParam = z.object({ id: z.coerce.number().int().positive() })
// A function, not a constant: uid() must be read per request, never once at import.
const mine = () => eq(plans.userId, uid())

const mineOption = (id: number) => and(eq(mealOptions.userId, uid()), eq(mealOptions.id, id))

const ownOption = (id: number) =>
  db
    .select({ id: mealOptions.id, planId: mealOptions.planId, mealSlot: mealOptions.mealSlot, name: mealOptions.name, prep: mealOptions.prep })
    .from(mealOptions)
    .where(mineOption(id))
    .get()

const ownPlan = (id: number) =>
  db
    .select()
    .from(plans)
    .where(and(mine(), eq(plans.id, id)))
    .get()

const activate = (id: number) => db.transaction((tx) => activatePlan(tx, id))

function replaceItems(optionId: number, items: { productId: number; quantity: number }[]) {
  db.transaction((tx) => {
    tx.delete(mealOptionItems).where(eq(mealOptionItems.mealOptionId, optionId)).run()
    if (items.length)
      tx.insert(mealOptionItems)
        .values(items.map((i) => ({ ...i, mealOptionId: optionId, userId: uid() })))
        .run()
  })
}

function missingProducts(items: { productId: number }[]) {
  const wanted = [...new Set(items.map((i) => i.productId))]
  if (!wanted.length) return false
  const found = db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.userId, uid()), inArray(products.id, wanted)))
    .all()
  return found.length !== wanted.length
}

export const planRoutes = new Hono()
  // Every plan, the active one first, each with what it is in one line: kcal a day (cheapest to richest option) and how many options.
  .get('/', (c) =>
    c.json(
      db
        .select()
        .from(plans)
        .where(mine())
        // The active one, then the most recently used (never-used ones last, newest first).
        .orderBy(desc(plans.isActive), desc(plans.activeUntil), desc(plans.updatedAt), asc(plans.name))
        .all()
        .map((p) => {
          const slots = loadPlan(p.id)?.slots ?? []
          const range = dailyRange(slots.map((s) => ({ slot: s.slot, options: s.options.map((o) => ({ id: o.id, kcal: o.totals.kcal })) })))
          return { ...p, options: slots.reduce((n, s) => n + s.options.length, 0), kcalMin: Math.round(range.min), kcalMax: Math.round(range.max) }
        }),
    ),
  )
  // The active plan in full, or null when none exists yet.
  .get('/active', (c) => {
    const active = db
      .select({ id: plans.id })
      .from(plans)
      .where(and(mine(), eq(plans.isActive, true)))
      .get()
    return c.json(active ? loadPlan(active.id) : null)
  })
  .get('/:id', zValidator('param', idParam), (c) => {
    const full = loadPlan(c.req.valid('param').id)
    return full ? c.json(full, 200) : c.json({ error: 'not_found' }, 404)
  })
  // Shopping list for the chosen weekdays of the schedule (default: the whole week).
  .get(
    '/:id/shopping',
    zValidator('param', idParam),
    zValidator(
      'query',
      z.object({
        days: z
          .string()
          .regex(/^[1-7](,[1-7])*$/)
          .optional(),
      }),
    ),
    (c) => {
      const full = loadPlan(c.req.valid('param').id)
      if (!full) return c.json({ error: 'not_found' }, 404)
      const days = c.req.valid('query').days?.split(',').map(Number) ?? [1, 2, 3, 4, 5, 6, 7]
      const lines = shoppingList(
        full.slots.flatMap((s) => s.options),
        full.schedule,
        days,
        (name) => FOOD_BY_NAME.get(name)?.aisle ?? 'Altro',
      )
      return c.json(
        {
          days,
          meals: full.schedule.filter((cell) => days.includes(cell.weekday)).length,
          aisles: byAisle(lines),
        },
        200,
      )
    },
  )
  // The first plan becomes active automatically.
  .post('/', zValidator('json', planInput), (c) => {
    const hasActive = db
      .select({ id: plans.id })
      .from(plans)
      .where(and(mine(), eq(plans.isActive, true)))
      .get()
    const row = db
      .insert(plans)
      .values({ ...c.req.valid('json'), userId: uid(), isActive: !hasActive, activeSince: hasActive ? null : serverToday() })
      .returning()
      .get()
    return c.json(row, 201)
  })
  .put('/:id', zValidator('param', idParam), zValidator('json', planInput), (c) => {
    const row = db
      .update(plans)
      .set({ ...c.req.valid('json'), updatedAt: sql`(unixepoch())` })
      .where(and(mine(), eq(plans.id, c.req.valid('param').id)))
      .returning()
      .get()
    return row ? c.json(row, 200) : c.json({ error: 'not_found' }, 404)
  })
  .post('/:id/activate', zValidator('param', idParam), (c) => {
    const { id } = c.req.valid('param')
    if (!ownPlan(id)) return c.json({ error: 'not_found' }, 404)
    activate(id)
    return c.json({ ok: true }, 200)
  })
  // Deleting the active plan hands "active" to the most recently updated remaining one.
  .delete('/:id', zValidator('param', idParam), (c) => {
    const row = db
      .delete(plans)
      .where(and(mine(), eq(plans.id, c.req.valid('param').id)))
      .returning()
      .get()
    if (!row) return c.json({ error: 'not_found' }, 404)
    const next = row.isActive && db.select({ id: plans.id }).from(plans).where(mine()).orderBy(desc(plans.updatedAt), desc(plans.id)).get()
    if (next) activate(next.id)
    return c.json({ ok: true }, 200)
  })
  .post('/:id/options', zValidator('param', idParam), zValidator('json', optionInput.extend(itemsInput.partial().shape)), (c) => {
    const { id } = c.req.valid('param')
    const { items = [], ...option } = c.req.valid('json')
    if (!ownPlan(id)) return c.json({ error: 'not_found' }, 404)
    if (missingProducts(items)) return c.json({ error: 'product_not_found' }, 400)
    const row = db
      .insert(mealOptions)
      .values({ ...option, planId: id, userId: uid() })
      .returning()
      .get()
    replaceItems(row.id, items)
    return c.json(row, 201)
  })
  // Set (or clear, with null) the suggested option of one cell of the weekly grid.
  .put('/:id/schedule', zValidator('param', idParam), zValidator('json', cellInput), (c) => {
    const { id } = c.req.valid('param')
    const { weekday, mealSlot, mealOptionId } = c.req.valid('json')
    if (!ownPlan(id)) return c.json({ error: 'not_found' }, 404)
    const cell = and(eq(planSchedule.planId, id), eq(planSchedule.weekday, weekday), eq(planSchedule.mealSlot, mealSlot))
    if (mealOptionId === null) {
      db.delete(planSchedule).where(cell).run()
      return c.json({ ok: true }, 200)
    }
    const option = ownOption(mealOptionId)
    if (!option || option.planId !== id || option.mealSlot !== mealSlot) return c.json({ error: 'invalid_option' }, 400)
    db.insert(planSchedule)
      .values({ userId: uid(), planId: id, weekday, mealSlot, mealOptionId })
      .onConflictDoUpdate({ target: [planSchedule.planId, planSchedule.weekday, planSchedule.mealSlot], set: { mealOptionId } })
      .run()
    return c.json({ ok: true }, 200)
  })
  .put('/options/:id', zValidator('param', idParam), zValidator('json', optionInput.pick({ name: true }).extend(itemsInput.shape)), (c) => {
    const { id } = c.req.valid('param')
    const { name, items } = c.req.valid('json')
    if (!ownOption(id)) return c.json({ error: 'not_found' }, 404)
    if (missingProducts(items)) return c.json({ error: 'product_not_found' }, 400)
    db.update(mealOptions)
      .set({ name, updatedAt: sql`(unixepoch())` })
      .where(mineOption(id))
      .run()
    replaceItems(id, items)
    return c.json({ ok: true }, 200)
  })
  .post('/options/:id/duplicate', zValidator('param', idParam), (c) => {
    const source = ownOption(c.req.valid('param').id)
    if (!source) return c.json({ error: 'not_found' }, 404)
    const items = db
      .select({ productId: mealOptionItems.productId, quantity: mealOptionItems.quantity })
      .from(mealOptionItems)
      .where(eq(mealOptionItems.mealOptionId, source.id))
      .all()
    const row = db
      .insert(mealOptions)
      .values({
        userId: uid(),
        planId: source.planId,
        mealSlot: source.mealSlot,
        name: `${source.name} (${locale() === 'en' ? 'copy' : 'copia'})`,
        prep: source.prep,
      })
      .returning()
      .get()
    replaceItems(row.id, items)
    return c.json(row, 201)
  })
  .delete('/options/:id', zValidator('param', idParam), (c) => {
    const row = db
      .delete(mealOptions)
      .where(mineOption(c.req.valid('param').id))
      .returning()
      .get()
    return row ? c.json({ ok: true }, 200) : c.json({ error: 'not_found' }, 404)
  })
