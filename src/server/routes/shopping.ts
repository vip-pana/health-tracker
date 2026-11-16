import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { and, asc, eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { shoppingItems } from '../db/schema'
import { uid } from '../auth/user'

const idParam = z.object({ id: z.coerce.number().int().positive() })
const mine = (id: number) => and(eq(shoppingItems.id, id), eq(shoppingItems.userId, uid()))

// The shopping list's own items, outside the plan: anything else to buy on the same trip.
export const shoppingRoutes = new Hono()
  .get('/', (c) => c.json(db.select().from(shoppingItems).where(eq(shoppingItems.userId, uid())).orderBy(asc(shoppingItems.id)).all(), 200))
  .post('/', zValidator('json', z.object({ name: z.string().trim().min(1).max(80) })), (c) => {
    const row = db
      .insert(shoppingItems)
      .values({ userId: uid(), name: c.req.valid('json').name })
      .returning()
      .get()
    return c.json(row, 201)
  })
  .patch('/:id', zValidator('param', idParam), zValidator('json', z.object({ done: z.boolean() })), (c) => {
    const row = db
      .update(shoppingItems)
      .set({ done: c.req.valid('json').done, updatedAt: sql`(unixepoch())` })
      .where(mine(c.req.valid('param').id))
      .returning()
      .get()
    return row ? c.json(row, 200) : c.json({ error: 'not_found' }, 404)
  })
  // The ticked ones, once the shop is done.
  .delete('/done', (c) => {
    db.delete(shoppingItems)
      .where(and(eq(shoppingItems.userId, uid()), eq(shoppingItems.done, true)))
      .run()
    return c.json({ ok: true }, 200)
  })
  .delete('/:id', zValidator('param', idParam), (c) => {
    db.delete(shoppingItems)
      .where(mine(c.req.valid('param').id))
      .run()
    return c.json({ ok: true }, 200)
  })
