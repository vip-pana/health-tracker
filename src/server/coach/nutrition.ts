import { z } from 'zod'
import { db } from '../db/client'
import { mealOptionItems, mealOptions, planSchedule, plans } from '../db/schema'
import { FOOD_BY_ID, FOOD_BY_NAME, SAME_KIND, byAisle, currentMonth, inSeason, monthName, seasonOf, type Aisle, type Food } from './foods'
import { productFor } from '../food-products'
import type { NewFood } from './plan-import'
import { activatePlan } from '../plans'
import { MEAL_SLOTS, macrosFor, slotBudgets, sumMacros, type MealSlot } from '../../shared/nutrition'
import { shoppingList } from '../../shared/shopping'
import type { EnergyResult } from '../../shared/energy'
import { uid } from '../auth/user'
import { coachText, type Problem } from './texts'

// What the model must return. Foods are ids from FOODS (everyday supermarket foods, see foods.ts).
export const nutritionOutput = z.object({
  explanation: z.string().min(1),
  plan: z.object({
    name: z.string().min(1),
    // How many weeks to follow it before changing it.
    weeks: z.number().int().min(2).max(16).nullish(),
    slots: z.array(z.enum(MEAL_SLOTS)).min(1),
    // The shopping list the model commits to before writing the dishes (a planning aid, not checked).
    foods: z.array(z.string()).optional(),
    options: z
      .array(
        z.object({
          mealSlot: z.enum(MEAL_SLOTS),
          name: z.string().min(1),
          prep: z.string().trim().max(600).nullish(),
          items: z.array(z.object({ food: z.string(), quantity: z.number().positive() })).min(1),
        }),
      )
      .min(1),
    // Option index (into `options`) suggested for each weekday and slot.
    schedule: z.array(z.object({ weekday: z.number().int().min(1).max(7), mealSlot: z.enum(MEAL_SLOTS), option: z.number().int().min(0) })).default([]),
  }),
  missingProducts: z.array(z.object({ name: z.string(), why: z.string().default('') })).default([]),
})

export type NutritionOutput = z.infer<typeof nutritionOutput>

// The validated, rescaled draft that the user sees and can approve.
export type NutritionDraft = {
  name: string
  // Weeks to follow it, from the coach (drafts since 2026-12-02).
  weeks?: number | null
  kcalTarget: number
  protein: number
  carbs: number
  fat: number
  slots: MealSlot[]
  budgets: Partial<Record<MealSlot, number>>
  options: {
    mealSlot: MealSlot
    name: string
    prep?: string | null
    // `food` = FOODS id (drafts made before 2026-10-31 carry a catalog `productId` instead); `newFood` = the
    // key of one of `newFoods` (an imported plan's food the table lacks). `source`/`doubt`: imports only.
    items: { food?: string; productId?: number; newFood?: string; name: string; quantity: number; unit: string; source?: string; doubt?: string | null }[]
    totals: ReturnType<typeof sumMacros>
    // An imported plan: the nutritionist's notes for the meal and what the coach is unsure about.
    notes?: string | null
    doubt?: string | null
  }[]
  schedule: { weekday: number; mealSlot: MealSlot; option: number }[]
  // "autunno · novembre": the season the plan was made for (Italian, also in the prompts).
  season?: string
  // The month behind `season` (1-12), so the app can name it in the user's language (drafts since 2026-11-09).
  month?: number
  missingProducts: { name: string; why: string }[]
  // A plan copied from the person's nutritionist (plan-import.ts): the foods the table lacks, with the
  // coach's estimated values, and the daily kcal the plan states (else its average).
  imported?: true
  newFoods?: NewFood[]
  dietitianKcal?: number | null
}

// The week's shopping list of a draft, before it becomes a plan: the same lines as the plan's
// (shared/shopping.ts), with the foods' pieces and aisles from the reference list.
export function draftShopping(d: NutritionDraft) {
  const ids = new Map<string, number>()
  const idOf = (name: string) => ids.get(name) ?? ids.set(name, ids.size + 1).get(name)!
  const options = d.options.map((o, i) => ({
    id: i,
    items: o.items.map((it) => {
      const food = (it.food ? FOOD_BY_ID.get(it.food) : undefined) ?? FOOD_BY_NAME.get(it.name)
      return {
        productId: idOf(it.name),
        name: it.name,
        baseUnit: it.unit === 'ml' ? ('ml' as const) : ('g' as const),
        pieceLabel: food?.piece?.label ?? null,
        pieceSize: food?.piece?.size ?? null,
        quantity: it.quantity,
      }
    }),
  }))
  const schedule = d.schedule.map((c) => ({ weekday: c.weekday, mealOptionId: c.option }))
  const lines = shoppingList(options, schedule, [1, 2, 3, 4, 5, 6, 7], (name) => FOOD_BY_NAME.get(name)?.aisle ?? 'Altro')
  return { meals: schedule.length, aisles: byAisle(lines) }
}

// Variety over the week: main meals need enough options to change most days.
export const MIN_MAIN_OPTIONS = 4
// A short shopping list: at most this many different foods per supermarket aisle in the whole plan.
export const AISLE_LIMITS: Record<Aisle, number> = {
  Frutta: 3,
  Verdura: 5,
  'Pane, pasta e cereali': 5,
  'Legumi e tofu': 2,
  'Carne e pesce': 6,
  'Latticini e uova': 4,
  'Olio, frutta secca e semi': 2,
  Altro: 2,
}
const aisleLimits = Object.entries(AISLE_LIMITS)
  .map(([a, n]) => `${a} ${n}`)
  .join(', ')
// Below this a product counts as a condiment (oil, honey, spices) and may repeat within a day.
export const CONDIMENT_G = 20
const MAIN_MEALS: MealSlot[] = ['colazione', 'pranzo', 'cena']

// `lang`: the language of every text the person reads (names, prep, explanation).
export const nutritionSystem = (
  lang: string,
) => `You are a sports nutritionist building a weekly meal plan inside a personal app. Write every text the person reads (plan name, dish names, prep, explanation, missingProducts) in ${lang}; FOODS names and meal codes stay as they are.
Hard rules:
- Build with everyday foods from any supermarket, picked from the FOODS list by their "id" (the app has their nutrition values). Never invent ids or nutrition values. The person's own pantry does not matter.
- Quantities are in the food's unit (g or ml), weighed as listed: pasta, rice and grains dry; legumes cooked; meat and fish raw. Use realistic portions; for pieces (eggs, slices, pots) use whole pieces.
- Respect excludedFoods strictly and foodPreferences as much as possible.
- The app computed the daily targets and per-meal kcal budgets: design every option close to its meal budget (the app will fine-tune quantities), with protein spread across meals so the day reaches the protein target.
- The plan covers a whole WEEK (Monday-Sunday): give ${MIN_MAIN_OPTIONS}-5 different options for each main meal you use (colazione, pranzo, cena) and 2 for each snack (spuntino, merenda). Each option is a complete realistic meal (not a single ingredient unless it makes sense, e.g. a snack).
- SHORT SHOPPING LIST (the most important rule): first choose the shopping list, "foods": FOODS ids, with at most this many per aisle (condiments included): ${aisleLimits}. Then build every option ONLY from those ids. Build the different dishes by combining the same staples in new ways (the same chicken in a salad, a wrap and with rice) instead of adding new products. One version of each food for the whole plan: one rice, one pasta, one bread, one yogurt, one milk (never both "Riso" and "Riso basmati", or "Yogurt greco" and "Skyr").
- Think in DISHES, not lists of ingredients: every option is a recognizable meal with a dish-like name in ${lang} (Italian examples: "Pasta al pomodoro e tonno", "Insalata di farro con ceci e feta", "Salmone con patate al forno", "Porridge con frutta"). Options of the same meal must be genuinely different dishes, with a different main protein or carb source. The name mentions only ingredients the option actually contains (no "pomodorini" if there are no tomatoes in the items).
- SEASON: follow the season given in the request (Italy). FOODS only lists fruit and vegetables in season this month: use those, and fit the dishes to the season — autumn/winter: warm dishes, soups and vellutate, legumes, oven-baked and stewed; spring/summer: fresh salads, cold pasta/rice/farro, grilled, raw vegetables, fresh fruit.
- Protein: about 30-40 g in each main meal and 10-20 g in each snack, so the day reaches the protein target.
- Variety across the day: the same product must NOT appear in two MAIN meals (colazione, pranzo, cena) of the same day (small condiments under ${CONDIMENT_G} g, like oil or honey, are fine). Snacks (spuntino, merenda) may reuse the plan's foods (yogurt, fruit, bread). Rotate protein sources across the week (eggs, poultry, fish, legumes, dairy, red meat… as the catalog allows): eggs at most once a day.
- For every option write "prep": how to make it in 2-4 short steps in ${lang} (one sentence each, separated by newlines), using only its own ingredients and quantities plus calorie-free additions (salt, pepper, spices, herbs, lemon, vinegar). Mention cooking times when useful; don't repeat the quantities (the app fine-tunes portions). No extra oil, butter, sugar or honey beyond what the items list, not even "if you like".
- Only combine foods that a person would really eat together (no chicken with chocolate sauce). Vegetables at lunch and dinner, fruit every day, fish 2-3 times a week, legumes 2-3 times a week, all from the same short list.
- "schedule" assigns an option index (0-based, into "options") to every weekday 1-7 (1 = Monday) and every used meal: 7 × meals cells. Never the same lunch or dinner on two consecutive days, and use every option at least once.
- "weeks": how many weeks to follow this plan before changing it (4-12), from the goal and the season: usually 6-8; shorter while cutting hard or when the season is about to turn, longer for maintenance. Mention it in the explanation.
- Write "explanation" in ${lang}, 4-8 short sentences: the logic of the plan, how it fits the goal and the person. No medical claims.
Reply with ONE JSON object only, no prose, matching:
{"explanation": string, "plan": {"name": string, "weeks": number, "foods": [string, ...], "slots": ["colazione"|"spuntino"|"pranzo"|"merenda"|"cena", ...], "options": [{"mealSlot": slot, "name": string, "prep": string, "items": [{"food": string, "quantity": number}]}], "schedule": [{"weekday": 1-7, "mealSlot": slot, "option": number}]}}`

// The foods that make a meal (condiments under CONDIMENT_G don't count as repeats).
const foodsOf = (o: { items: { name: string; quantity: number }[] }) => o.items.filter((i) => i.quantity > CONDIMENT_G).map((i) => i.name)

// Round to something you can weigh or count: whole pieces when the product has a piece size, else 5 g/ml.
function roundQty(q: number, p: Food) {
  if (p.piece && q >= p.piece.size * 0.75) return Math.max(1, Math.round(q / p.piece.size)) * p.piece.size
  return Math.max(5, Math.round(q / 5) * 5)
}

/**
 * Check the model's plan against the catalog and the targets, then rescale each option to its meal
 * budget so kcal are right by construction. Returns the draft plus problems worth a retry and
 * warnings worth showing.
 */
export function validateNutrition(out: NutritionOutput, targets: EnergyResult, excluded: string | null, month = currentMonth()) {
  const problems: Problem[] = []
  const warnings: string[] = []
  const say = coachText().problems
  const slotName = (s: MealSlot) => coachText().slots[s]
  const ids = [...new Set(out.plan.options.flatMap((o) => o.items.map((i) => i.food)))]
  const catalog = FOOD_BY_ID
  const unknown = ids.filter((id) => !catalog.has(id))
  if (unknown.length) problems.push({ fix: `Unknown food id(s): ${unknown.join(', ')}. Use only ids from FOODS.`, note: say.unknownFoods(unknown.length) })
  const offSeason = ids.filter((id) => catalog.has(id) && !inSeason(catalog.get(id)!, month)).map((id) => catalog.get(id)!.name)
  if (offSeason.length)
    problems.push({
      fix: `Out of season in ${monthName(month)}: ${offSeason.join(', ')}. Use fruit and vegetables in season (those listed in FOODS).`,
      note: say.offSeason(offSeason.join(', ')),
    })

  const slots = MEAL_SLOTS.filter((s) => out.plan.slots.includes(s))
  const budgets = slotBudgets(targets.kcalTarget, slots)
  for (const s of slots)
    if (!out.plan.options.some((o) => o.mealSlot === s))
      problems.push({ fix: `Meal "${s}" is listed in slots but has no options.`, note: say.slotEmpty(slotName(s)) })

  // Excluded foods: a plain word match on product names is enough to catch the obvious misses.
  const banned = (excluded ?? '')
    .toLowerCase()
    .split(/[,;\n]+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 2)

  const options: NutritionDraft['options'] = []
  out.plan.options.forEach((o, index) => {
    if (!slots.includes(o.mealSlot)) {
      problems.push({ fix: `Option ${index} uses meal "${o.mealSlot}" which is not in slots.`, note: say.slotUnused(o.name) })
      return
    }
    const items = o.items.filter((i) => catalog.has(i.food))
    if (!items.length) return
    for (const i of items) {
      const name = catalog.get(i.food)!.name.toLowerCase()
      const hit = banned.find((b) => name.includes(b))
      if (hit)
        problems.push({
          fix: `Option "${o.name}" uses "${catalog.get(i.food)!.name}", but the person excludes "${hit}".`,
          note: say.excluded(o.name, catalog.get(i.food)!.name),
        })
    }
    const raw = sumMacros(items.map((i) => macrosFor(catalog.get(i.food)!, i.quantity))).kcal
    const budget = budgets[o.mealSlot]!
    // Portions scale at most 0.5×–2×: beyond that the meal itself is the wrong size.
    const factor = Math.min(2, Math.max(0.5, raw > 0 ? budget / raw : 1))
    const scaled = items.map((i) => {
      const p = catalog.get(i.food)!
      return { food: p.id, name: p.name, quantity: roundQty(i.quantity * factor, p), unit: p.unit }
    })
    const totals = sumMacros(scaled.map((i) => macrosFor(catalog.get(i.food)!, i.quantity)))
    if (Math.abs(totals.kcal - budget) > budget * 0.15)
      problems.push({
        fix: `Option "${o.name}" has ${Math.round(raw)} kcal but the ${o.mealSlot} budget is ${budget}: redesign it closer to the budget.`,
        note: say.offBudget(o.name, slotName(o.mealSlot), Math.round(totals.kcal), budget),
      })
    options.push({ mealSlot: o.mealSlot, name: o.name, prep: o.prep || null, items: scaled, totals })
  })

  // A short shopping list: few foods, one version of each.
  const used = new Set(options.flatMap((o) => o.items.flatMap((i) => (i.food ? [i.food] : []))))
  for (const [aisle, max] of Object.entries(AISLE_LIMITS)) {
    const inAisle = [...used].filter((id) => catalog.get(id)!.aisle === aisle)
    if (inAisle.length > max) {
      // Name each food with how many options use it, so the model knows which ones to drop.
      const uses = inAisle.map((id) => `${catalog.get(id)!.name} (${options.filter((o) => o.items.some((i) => i.food === id)).length})`)
      problems.push({
        fix: `Aisle "${aisle}" has ${inAisle.length} different foods, at most ${max}: ${uses.join(', ')}. Keep the ones used most and replace the others with foods already in the plan; rename the dishes you change (the name mentions only foods the option contains) and fix their prep.`,
        note: say.aisle(aisle, inAisle.length, max),
      })
    }
  }
  for (const kind of SAME_KIND) {
    const both = kind.filter((id) => used.has(id))
    if (both.length > 1)
      problems.push({
        fix: `The plan uses ${both.map((id) => `"${catalog.get(id)!.name}"`).join(' and ')}: pick one of them for the whole plan, so the shopping list has a single version; rename the dishes you change.`,
        note: say.sameKind(both.map((id) => catalog.get(id)!.name).join(', ')),
      })
  }

  // A week, not a day: main meals need several options to rotate.
  for (const s of slots.filter((x) => MAIN_MEALS.includes(x))) {
    const n = options.filter((o) => o.mealSlot === s).length
    if (n && n < MIN_MAIN_OPTIONS)
      problems.push({
        fix: `Meal "${s}" has only ${n} option(s): give at least ${MIN_MAIN_OPTIONS} different ones so the week varies.`,
        note: say.fewOptions(slotName(s), n, MIN_MAIN_OPTIONS),
      })
  }

  // Average day across the options: does protein land near the target?
  const avgDay = sumMacros(
    slots.map((s) => {
      const of = options.filter((o) => o.mealSlot === s)
      const n = of.length || 1
      const t = sumMacros(of.map((o) => o.totals))
      return { kcal: t.kcal / n, protein: t.protein / n, carbs: t.carbs / n, fat: t.fat / n }
    }),
  )
  if (avgDay.protein < targets.protein * 0.85)
    problems.push({
      fix: `Average protein is ${Math.round(avgDay.protein)} g, target ${targets.protein} g: add protein sources.`,
      note: say.lowProtein(Math.round(avgDay.protein), targets.protein),
    })
  if (Math.abs(avgDay.kcal - targets.kcalTarget) > targets.kcalTarget * 0.1) warnings.push(coachText().avgDayOff(Math.round(avgDay.kcal), targets.kcalTarget))

  // Schedule: keep valid cells; fill the rest by rotating options of the slot.
  const schedule: NutritionDraft['schedule'] = []
  for (let weekday = 1; weekday <= 7; weekday++) {
    for (const s of slots) {
      const ofSlot = options.map((o, i) => ({ o, i })).filter((x) => x.o.mealSlot === s)
      if (!ofSlot.length) continue
      const cell = out.plan.schedule.find((c) => c.weekday === weekday && c.mealSlot === s)
      const original = cell ? out.plan.options[cell.option] : undefined
      const wanted = (original ? ofSlot.find((x) => x.o.name === original.name) : undefined) ?? ofSlot[(weekday - 1) % ofSlot.length]!
      // Starting from the model's pick, take the first option that shares no food with the meals
      // already set for the day and (lunch/dinner) is not yesterday's: the app fixes the calendar
      // itself before blaming the options.
      const yesterday = schedule.find((c) => c.weekday === weekday - 1 && c.mealSlot === s)?.option
      // Only main meals must not share foods: snacks reuse the short shopping list.
      const main = MAIN_MEALS.includes(s)
      const today = new Set(
        main ? schedule.filter((c) => c.weekday === weekday && MAIN_MEALS.includes(c.mealSlot)).flatMap((c) => foodsOf(options[c.option]!)) : [],
      )
      const start = ofSlot.findIndex((x) => x.i === wanted.i)
      const rotated = ofSlot.map((_, k) => ofSlot[(start + k) % ofSlot.length]!)
      const fits = (x: (typeof ofSlot)[number], strict: boolean) =>
        !(MAIN_MEALS.includes(s) && x.i === yesterday && ofSlot.length > 1) && (!strict || !foodsOf(x.o).some((f) => today.has(f)))
      const picked = rotated.find((x) => fits(x, true)) ?? rotated.find((x) => fits(x, false)) ?? wanted
      schedule.push({ weekday, mealSlot: s, option: picked.i })
    }
  }

  // Variety within each day: the same food in two meals of a day (eggs at breakfast and lunch…).
  const repeats: string[] = []
  const repeatNotes: string[] = []
  for (let weekday = 1; weekday <= 7; weekday++) {
    const seen = new Map<string, MealSlot[]>()
    for (const c of schedule.filter((x) => x.weekday === weekday && MAIN_MEALS.includes(x.mealSlot))) {
      for (const it of options[c.option]!.items) if (it.quantity > CONDIMENT_G) seen.set(it.name, [...(seen.get(it.name) ?? []), c.mealSlot])
    }
    const dayRepeats = [...seen].filter(([, meals]) => meals.length > 1)
    for (const [name, meals] of dayRepeats) repeats.push(`weekday ${weekday}: "${name}" in ${meals.join(' and ')}`)
    // For the user, one line per day: "Martedì: Uova (colazione, cena), Parmigiano (pranzo, cena)".
    if (dayRepeats.length)
      repeatNotes.push(say.repeat(say.weekdays[weekday - 1]!, dayRepeats.map(([name, meals]) => `${name} (${meals.map(slotName).join(', ')})`).join(', ')))
  }
  if (repeats.length)
    problems.push({
      fix: `The same food appears in more than one meal of the same day (${repeats.slice(0, 6).join('; ')}${repeats.length > 6 ? `; +${repeats.length - 6} more` : ''}). Change the options or the schedule so each day uses different foods.`,
      note: say.repeats(repeatNotes.join('; ')),
    })

  const draft: NutritionDraft = {
    name: out.plan.name,
    weeks: out.plan.weeks ?? null,
    kcalTarget: targets.kcalTarget,
    protein: targets.protein,
    carbs: targets.carbs,
    fat: targets.fat,
    slots,
    budgets,
    options,
    schedule,
    season: `${seasonOf(month)} · ${monthName(month)}`,
    month,
    missingProducts: out.missingProducts,
  }
  return { draft, problems, warnings }
}

// An imported food the table lacks, as a table food: the product gets the coach's estimate.
const estimatedFood = (d: NutritionDraft, key: string): Food => {
  const n = d.newFoods!.find((x) => x.key === key)!
  return { id: n.key, name: n.name, unit: n.unit, kcal: n.kcal, protein: n.protein, carbs: n.carbs, fat: n.fat, aisle: 'Altro' }
}

// Approve: the draft becomes the active plan (the previous one is kept, inactive). Targets are not
// copied: they live in the profile (see profileSnapshot).
export function applyNutrition(d: NutritionDraft) {
  return db.transaction((tx) => {
    const plan = tx
      .insert(plans)
      .values({ userId: uid(), name: d.name, weeks: d.weeks ?? null })
      .returning()
      .get()
    activatePlan(tx, plan.id)
    const optionIds = d.options.map((o) => {
      const row = tx
        .insert(mealOptions)
        .values({ userId: uid(), planId: plan.id, mealSlot: o.mealSlot, name: o.name, prep: o.prep ?? null })
        .returning()
        .get()
      tx.insert(mealOptionItems)
        .values(
          o.items.map((i) => ({
            userId: uid(),
            mealOptionId: row.id,
            productId: i.productId ?? productFor(tx, i.newFood ? estimatedFood(d, i.newFood) : FOOD_BY_ID.get(i.food!)!),
            quantity: i.quantity,
          })),
        )
        .run()
      return row.id
    })
    if (d.schedule.length)
      tx.insert(planSchedule)
        .values(d.schedule.map((c) => ({ userId: uid(), planId: plan.id, weekday: c.weekday, mealSlot: c.mealSlot, mealOptionId: optionIds[c.option]! })))
        .run()
    return plan.id
  })
}
