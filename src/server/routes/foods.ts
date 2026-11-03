import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { and, eq } from 'drizzle-orm'
import { db } from '../db/client'
import { products } from '../db/schema'
import { FOODS, FOOD_BY_ID } from '../coach/foods'
import { productFor } from '../food-products'
import { uid } from '../auth/user'

// Search ignores case and accents ("caffe" finds "Caffè").
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

// The everyday supermarket foods (coach/foods.ts) the user can add to a meal or a plan option.
export const foodRoutes = new Hono()
  .get('/', zValidator('query', z.object({ q: z.string().optional() })), (c) => {
    const q = fold(c.req.valid('query').q?.trim() ?? '')
    const hits = q ? FOODS.filter((f) => fold(f.name).includes(q)) : FOODS
    // Names that start with the query first.
    hits.sort((a, b) => Number(fold(b.name).startsWith(q)) - Number(fold(a.name).startsWith(q)) || a.name.localeCompare(b.name, 'it'))
    return c.json(hits.slice(0, 20).map((f) => ({ id: f.id, name: f.name, unit: f.unit, kcal: f.kcal, aisle: f.aisle })))
  })
  // The product behind a food (created the first time), ready to go into a meal or an option.
  .post('/:id/product', zValidator('param', z.object({ id: z.string() })), (c) => {
    const food = FOOD_BY_ID.get(c.req.valid('param').id)
    if (!food) return c.json({ error: 'not_found' }, 404)
    const id = db.transaction((tx) => productFor(tx, food))
    return c.json(
      db
        .select()
        .from(products)
        .where(and(eq(products.userId, uid()), eq(products.id, id)))
        .get()!,
      200,
    )
  })
