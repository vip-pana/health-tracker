import { and, eq } from 'drizzle-orm'
import type { Tx } from './db/client'
import { products } from './db/schema'
import type { Food } from './coach/foods'
import { uid } from './auth/user'

// The product for a FOODS entry: the one made earlier (same name), or a new one with the reference
// values. Plans and the diary are made of products; foods become products only when used.
export function productFor(tx: Tx, food: Food) {
  const found = tx
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.userId, uid()), eq(products.name, food.name)))
    .get()
  if (found) return found.id
  return tx
    .insert(products)
    .values({
      userId: uid(),
      name: food.name,
      source: 'manual',
      baseUnit: food.unit,
      kcal: food.kcal,
      protein: food.protein,
      carbs: food.carbs,
      fat: food.fat,
      pieceLabel: food.piece?.label ?? null,
      pieceSize: food.piece?.size ?? null,
    })
    .returning({ id: products.id })
    .get().id
}
