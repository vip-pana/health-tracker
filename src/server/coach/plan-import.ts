import { z } from 'zod'
import { and, eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { aiProposals, coachMessages, type AiProposal } from '../db/schema'
import { MEAL_SLOTS, macrosFor, sumMacros, type MealSlot } from '../../shared/nutrition'
import { profileSnapshot } from '../profile'
import { uid } from '../auth/user'
import type { ChatMessage } from './llm'
import { askForDraft, startInBackground } from './generation'
import { coachText, replyLanguage, type Problem } from './texts'
import { FOODS, FOOD_BY_ID } from './foods'
import type { NutritionDraft } from './nutrition'

/*
  A meal plan someone else wrote (the person's nutritionist), read from a PDF, photos or pasted text and
  copied as it is: the coach transcribes, it does not design. Foods are matched to the app's table of
  everyday foods (foods.ts); what the table lacks gets values estimated by the coach, marked for the
  person to check, and becomes a product only when the draft is approved. Like the trainer's program
  (import.ts) the draft asks "did I get it right?": yes makes it the active plan, no asks what is wrong.
*/

const importItem = z.object({
  // The line of the plan this food comes from, as written there.
  source: z.string().trim().max(200).default(''),
  food: z.string().trim().nullish(),
  // Not in FOODS: the coach's estimate per 100 g/ml, from standard food tables.
  newFood: z
    .object({
      name: z.string().trim().min(1).max(80),
      unit: z.enum(['g', 'ml']).default('g'),
      kcal: z.number().min(0).max(900),
      protein: z.number().min(0).max(100),
      carbs: z.number().min(0).max(100),
      fat: z.number().min(0).max(100),
    })
    .nullish(),
  quantity: z.number().positive().max(2000),
  doubt: z.string().trim().max(200).nullish(),
})

export const planImportOutput = z.object({
  explanation: z.string().min(1),
  plan: z.object({
    name: z.string().trim().min(1).max(80),
    weeks: z.number().int().min(1).max(52).nullish(),
    // The daily kcal the nutritionist states, when the plan says it.
    kcalPerDay: z.number().min(800).max(6000).nullish(),
    options: z
      .array(
        z.object({
          mealSlot: z.enum(MEAL_SLOTS),
          name: z.string().trim().min(1).max(80),
          notes: z.string().trim().max(400).nullish(),
          doubt: z.string().trim().max(200).nullish(),
          items: z.array(importItem).min(1),
        }),
      )
      .min(1),
    // Option index (into `options`) for each weekday and meal; empty when the plan names no days.
    schedule: z.array(z.object({ weekday: z.number().int().min(1).max(7), mealSlot: z.enum(MEAL_SLOTS), option: z.number().int().min(0) })).default([]),
  }),
})

// A food the table lacks, as the draft keeps it until approval makes it a product.
export type NewFood = { key: string; name: string; unit: 'g' | 'ml'; kcal: number; protein: number; carbs: number; fat: number }

// Every food, season or not (the nutritionist decides), the stand-ins for "frutta/verdura di stagione" included.
const foodTable = () =>
  FOODS.map(
    (x) =>
      `${x.id} | ${x.name} | ${x.kcal} kcal P${x.protein} C${x.carbs} F${x.fat} per 100${x.unit}${x.piece ? ` | 1 ${x.piece.label} = ${x.piece.size}${x.unit}` : ''}`,
  ).join('\n')

export const planImportSystem = (
  lang: string,
) => `You copy a meal plan written by a nutritionist or dietitian into a nutrition app. You TRANSCRIBE, you do not design: keep the meals, the alternatives, the foods and the quantities exactly as written, even where you would do otherwise. Never add, drop or swap foods.
The text comes from a PDF or photos: lines may be broken or columns mixed. Rebuild the plan as the nutritionist meant it.
Meals: each meal goes in one of these slots: "colazione" (breakfast), "spuntino" (mid-morning snack), "pranzo" (lunch), "merenda" (afternoon snack), "cena" (dinner). A pre/post-workout snack goes in the nearest snack slot.
Options: every alternative the nutritionist gives for a meal ("oppure", "in alternativa", A/B, a numbered list of choices) is one option with all its foods. "name": a short dish-like name in ${lang} made from what it contains ("Yogurt e avena", "Pasta al pomodoro e tonno").
Days: when the plan is a menu day by day ("lunedì pranzo: …"), each distinct meal is one option (the same meal on several days is ONE option) and "schedule" maps every weekday (1 = Monday) and meal to its option index (0-based, into "options"). When the plan names no days, "schedule": [] (the app spreads the alternatives over the week).
Foods: "food" = the id from FOODS of the same food, by meaning, not spelling ("fesa di tacchino" = tacchino; "pane comune"/"pane bianco" = pane; "fiocchi di avena" = avena; "frutta di stagione" or fruit not named = frutta-stagione; "verdura", "contorno di verdure", vegetables not named = verdura-stagione; "legumi" dry = legumi-secchi, cooked = the cooked legume). Only when FOODS has nothing like it: "food": null and "newFood" with an Italian name, "unit" and your best estimate of kcal, protein, carbs and fat per 100 g (or ml) from standard food composition tables (CREA, USDA); then say in "doubt" that the values are estimated.
Quantities in the food's unit (g or ml), weighed as the nutritionist means (pasta and rice dry, meat and fish raw unless written otherwise):
- grams or ml as written;
- pieces with the piece size from FOODS ("2 fette di pane" = 2 × 40 g, "1 uovo" = 55 g, "1 vasetto di yogurt greco" = 170 g); a piece FOODS has no size for: a usual weight, and say so in "doubt";
- "q.b.", "a piacere", "a volontà", no quantity: vegetables 200 g, fruit 150 g, oil 10 g, anything else a usual portion; say so in "doubt";
- a daily allowance ("olio 30 g al giorno", "pane 100 g al giorno"): split it across the meals it is meant for and say so in "doubt".
Equivalences inside a meal ("pane 50 g oppure 2 fette biscottate", "a scelta tra…"): keep the first in the items and write the others in the option's "notes" in ${lang}. "notes" also holds the nutritionist's instructions for that meal (cooking, timing); null when there is nothing.
"source": the food's line as written (short). "doubt" (items and options): one short sentence in ${lang} only when something is unclear or approximated; null otherwise. Plain words for the person, never JSON field names.
"kcalPerDay": the daily kcal the plan states (a single number; the middle of a range), else null. "weeks": how long to follow it if written, else null. "name": the plan's title, else "Piano del nutrizionista" in ${lang}.
"explanation" in ${lang}: 2-4 short sentences addressed to the person, saying what you understood (meals, how many alternatives, days, anything estimated or approximated) and asking them to check it.
Reply with ONE JSON object only, no prose, matching:
{"explanation": string, "plan": {"name": string, "weeks": number|null, "kcalPerDay": number|null, "options": [{"mealSlot": slot, "name": string, "notes": string|null, "doubt": string|null, "items": [{"source": string, "food": string|null, "newFood": {"name": string, "unit": "g"|"ml", "kcal": number, "protein": number, "carbs": number, "fat": number}|null, "quantity": number, "doubt": string|null}]}], "schedule": [{"weekday": 1-7, "mealSlot": slot, "option": number}]}}`

export function planImportMessages(text: string, note: string | null): ChatMessage[] {
  return [
    { role: 'system', content: planImportSystem(replyLanguage()) },
    {
      role: 'user',
      content: [
        'Copy this meal plan into the app.',
        note ? `The person adds: "${note}"` : null,
        `FOODS (id | name | per 100 | piece):\n${foodTable()}`,
        `MEAL PLAN TEXT:\n"""\n${text}\n"""`,
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
  ]
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

/*
  When the plan names no days, its alternatives take turns over the week, meal by meal (Monday the first,
  Tuesday the second, …), as the coach's own plans do; the person changes them on the plan's page.
*/
function spread(options: { mealSlot: MealSlot }[]) {
  return MEAL_SLOTS.flatMap((slot) => {
    const own = options.flatMap((o, i) => (o.mealSlot === slot ? [i] : []))
    return own.length ? [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, mealSlot: slot, option: own[(weekday - 1) % own.length]! })) : []
  })
}

// The average kcal of a day of the plan, by its week (the number its target is compared with).
export const dailyKcal = (d: Pick<NutritionDraft, 'options' | 'schedule'>) => d.schedule.reduce((n, c) => n + (d.options[c.option]?.totals.kcal ?? 0), 0) / 7

export function validatePlanImport(out: z.infer<typeof planImportOutput>) {
  const problems: Problem[] = []
  const { targets } = profileSnapshot()
  const fresh = new Map<string, NewFood>()
  const unknown = new Set<string>()
  let missing = 0

  const options = out.plan.options.map((o) => {
    type Item = NutritionDraft['options'][number]['items'][number] & { macros: ReturnType<typeof macrosFor> }
    const items = o.items.flatMap((it): Item[] => {
      const food = it.food ? FOOD_BY_ID.get(it.food) : undefined
      if (food) {
        const macros = macrosFor(food, it.quantity)
        return [{ food: food.id, name: food.name, quantity: it.quantity, unit: food.unit, source: it.source, doubt: it.doubt ?? null, macros }]
      }
      if (it.food) unknown.add(it.food)
      if (!it.newFood) {
        if (!it.food) missing++
        return []
      }
      const key = norm(it.newFood.name)
      const made = fresh.get(key) ?? { key, ...it.newFood }
      fresh.set(key, made)
      return [
        {
          newFood: key,
          name: made.name,
          quantity: it.quantity,
          unit: made.unit,
          source: it.source,
          doubt: it.doubt ?? coachText().estimatedFood,
          macros: macrosFor(made, it.quantity),
        },
      ]
    })
    return {
      mealSlot: o.mealSlot,
      name: o.name,
      notes: o.notes ?? null,
      doubt: o.doubt ?? null,
      items: items.map(({ macros: _, ...rest }) => rest),
      totals: sumMacros(items.map((i) => i.macros)),
    }
  })
  if (unknown.size)
    problems.push({
      fix: `Unknown food id(s): ${[...unknown].join(', ')}. Use only ids from FOODS, or food null with newFood.`,
      note: coachText().problems.unknownFoods(unknown.size),
    })
  if (missing) problems.push({ fix: `${missing} item(s) have neither food nor newFood.`, note: coachText().problems.unknownFoods(missing) })
  const bad = out.plan.schedule.filter((c) => out.plan.options[c.option]?.mealSlot !== c.mealSlot)
  if (bad.length)
    problems.push({ fix: `${bad.length} schedule cell(s) point to a missing option or one of another meal.`, note: coachText().problems.planSchedule })
  if (options.some((o) => !o.items.length)) problems.push({ fix: 'An option has no foods left.', note: coachText().problems.planEmptyOption })

  const schedule = out.plan.schedule.length ? out.plan.schedule.filter((c) => !bad.includes(c)) : spread(options)
  const draft: NutritionDraft = {
    imported: true,
    name: out.plan.name,
    weeks: out.plan.weeks ?? null,
    kcalTarget: targets?.kcalTarget ?? 0,
    protein: targets?.protein ?? 0,
    carbs: targets?.carbs ?? 0,
    fat: targets?.fat ?? 0,
    slots: MEAL_SLOTS.filter((s) => options.some((o) => o.mealSlot === s)),
    budgets: {},
    options,
    schedule,
    missingProducts: [],
    newFoods: [...fresh.values()],
    dietitianKcal: null,
  }
  draft.dietitianKcal = Math.round(out.plan.kcalPerDay ?? dailyKcal(draft))
  return { draft, problems, warnings: [] as string[] }
}

// The same loop as the coach's own drafts (generation.ts), with the copy's own check.
export function generatePlanImport(messages: ChatMessage[], opts: { fetchFn?: typeof fetch; timeoutMs?: number } = {}) {
  return askForDraft(
    messages,
    (raw) => {
      const parsed = planImportOutput.parse(raw)
      return { ...validatePlanImport(parsed), explanation: parsed.explanation }
    },
    { ...opts, thinking: false, maxTokens: 12000 },
  )
}

const run = (messages: ChatMessage[], request: string | null) =>
  startInBackground({ kind: 'piano_alimentare', origin: 'importazione', request, sent: messages }, () => generatePlanImport(messages))

// The chat follows an import like any other draft: what the person asked, then a card for the draft.
function inChat(asked: string, p: { id: number }) {
  db.insert(coachMessages).values({ userId: uid(), role: 'user', kind: 'action', content: asked }).run()
  db.insert(coachMessages).values({ userId: uid(), role: 'assistant', kind: 'proposal', proposalId: p.id, content: coachText().planImportStarted }).run()
}

/** The plan's text (read from a PDF on the phone, from photos by the coach, or pasted). */
export function startPlanImport(text: string, note: string | null) {
  const row = run(planImportMessages(text, note), note)
  inChat(note ? `${coachText().planImportAction}: ${note}` : coachText().planImportAction, row)
  return row
}

/** "No, it's not right": the same conversation plus the correction; without one, the import is asked again. */
export function correctPlanImport(p: AiProposal, correction: string | null) {
  const sent = (p.sent ?? []) as ChatMessage[]
  const messages: ChatMessage[] =
    correction && p.reply
      ? [
          ...sent,
          { role: 'assistant', content: p.reply },
          { role: 'user', content: `The person checked your copy and says: "${correction}". Fix it and reply with the full corrected JSON.` },
        ]
      : sent
  const row = run(messages, correction ?? p.request)
  if (correction) inChat(coachText().planImportCorrection(correction), row)
  else
    db.update(coachMessages)
      .set({ proposalId: row.id })
      .where(and(eq(coachMessages.userId, uid()), eq(coachMessages.proposalId, p.id)))
      .run()
  db.update(aiProposals)
    .set({ status: 'scartata', updatedAt: sql`(unixepoch())` })
    .where(and(eq(aiProposals.userId, uid()), eq(aiProposals.id, p.id)))
    .run()
  return row
}
