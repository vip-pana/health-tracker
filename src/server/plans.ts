import { and, asc, eq, inArray, ne } from 'drizzle-orm'
import { db, type Tx } from './db/client'
import { mealOptionItems, mealOptions, planSchedule, plans, products } from './db/schema'
import { MEAL_SLOTS, macrosFor, sumMacros } from '../shared/nutrition'
import { uid } from './auth/user'
import { serverToday } from './profile'

/*
  Makes a plan the active one: the one active until now ends today (activeUntil), the new one starts
  today (activeSince). Activating the plan already active changes nothing, so its weeks keep counting.
*/
export function activatePlan(tx: Tx, id: number, today = serverToday()) {
  tx.update(plans)
    .set({ isActive: false, activeUntil: today })
    .where(and(eq(plans.userId, uid()), eq(plans.isActive, true), ne(plans.id, id)))
    .run()
  tx.update(plans)
    .set({ isActive: true, activeSince: today, activeUntil: null })
    .where(and(eq(plans.userId, uid()), eq(plans.id, id), eq(plans.isActive, false)))
    .run()
}

export const activePlan = () =>
  db
    .select()
    .from(plans)
    .where(and(eq(plans.userId, uid()), eq(plans.isActive, true)))
    .get()

// A plan with its options grouped by slot (items, per-item and total macros) and the weekly schedule.
export function loadPlan(planId: number) {
  const plan = db
    .select()
    .from(plans)
    .where(and(eq(plans.userId, uid()), eq(plans.id, planId)))
    .get()
  if (!plan) return null

  const options = db.select().from(mealOptions).where(eq(mealOptions.planId, planId)).orderBy(asc(mealOptions.name), asc(mealOptions.id)).all()
  const items = options.length
    ? db
        .select({
          id: mealOptionItems.id,
          mealOptionId: mealOptionItems.mealOptionId,
          productId: mealOptionItems.productId,
          quantity: mealOptionItems.quantity,
          name: products.name,
          brand: products.brand,
          baseUnit: products.baseUnit,
          packageSize: products.packageSize,
          pieceLabel: products.pieceLabel,
          pieceSize: products.pieceSize,
          per100: { kcal: products.kcal, protein: products.protein, carbs: products.carbs, fat: products.fat },
        })
        .from(mealOptionItems)
        .innerJoin(products, eq(products.id, mealOptionItems.productId))
        .where(
          inArray(
            mealOptionItems.mealOptionId,
            options.map((o) => o.id),
          ),
        )
        .orderBy(asc(mealOptionItems.id))
        .all()
    : []

  const withMacros = options.map((o) => {
    const own = items.filter((i) => i.mealOptionId === o.id).map((i) => ({ ...i, macros: macrosFor(i.per100, i.quantity) }))
    return { id: o.id, mealSlot: o.mealSlot, name: o.name, prep: o.prep, items: own, totals: sumMacros(own.map((i) => i.macros)) }
  })

  const schedule = db
    .select({ weekday: planSchedule.weekday, mealSlot: planSchedule.mealSlot, mealOptionId: planSchedule.mealOptionId })
    .from(planSchedule)
    .where(eq(planSchedule.planId, planId))
    .all()

  return {
    plan,
    slots: MEAL_SLOTS.map((slot) => ({ slot, options: withMacros.filter((o) => o.mealSlot === slot) })),
    schedule,
  }
}
