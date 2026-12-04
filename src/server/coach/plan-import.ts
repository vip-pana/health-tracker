import { z } from 'zod'
import { and, eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { aiProposals, coachMessages, type AiProposal } from '../db/schema'
import { MEAL_SLOTS, macrosFor, sumMacros, type MealSlot } from '../../shared/nutrition'
import { profileSnapshot } from '../profile'
import { uid } from '../auth/user'
import type { ChatMessage } from './llm'
import { askForDraft, startInBackground } from './generation'
import { newChat } from './chat'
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

// Text that runs long is cut, not refused: a long note is no reason to ask the whole plan again.
const text = (max: number) =>
  z
    .string()
    .trim()
    .transform((s) => (s.length > max ? `${s.slice(0, max - 1)}…` : s))

const importItem = z.object({
  // The line of the plan this food comes from, as written there.
  source: text(200).default(''),
  food: z.string().trim().nullish(),
  // Not in FOODS: the coach's estimate per 100 g/ml, from standard food tables.
  newFood: z
    .object({
      name: text(80).pipe(z.string().min(1)),
      unit: z.enum(['g', 'ml']).default('g'),
      kcal: z.number().min(0).max(900),
      protein: z.number().min(0).max(100),
      carbs: z.number().min(0).max(100),
      fat: z.number().min(0).max(100),
    })
    .nullish(),
  quantity: z.number().positive().max(2000),
  doubt: text(300).nullish(),
})

export const planImportOutput = z.object({
  explanation: z.string().min(1),
  plan: z.object({
    name: text(80).pipe(z.string().min(1)),
    weeks: z.number().int().min(1).max(52).nullish(),
    // The daily kcal the nutritionist states, when the plan says it.
    kcalPerDay: z.number().min(800).max(6000).nullish(),
    options: z
      .array(
        z.object({
          mealSlot: z.enum(MEAL_SLOTS),
          name: text(80).pipe(z.string().min(1)),
          notes: text(1500).nullish(),
          doubt: text(300).nullish(),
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
Options: an option is a WHOLE MEAL. A new option only where the nutritionist offers a whole different meal ("Menu A / Menu B", "in alternativa a tutto il pranzo"). "Oppure" / "in alternativa" written under ONE food ("50 g orzo · Oppure: pasta 50 g · Oppure: riso 50 g") is a swap of that food only: it NEVER makes a new option (see equivalences below). "name": a short dish-like name in ${lang} made from what it contains ("Yogurt e avena", "Pasta al pomodoro e tonno").
Days: when the plan is a menu day by day ("Lunedì – Pranzo: …"), each meal of each day is one option, the same meal on several days is ONE option (reuse its index), and "schedule" has EVERY weekday (1 = Monday) and meal the menu fills, each pointing to its option index (0-based, into "options"). Only the first week when the plan repeats the same week. When the plan names no days, "schedule": [] (the app spreads the alternatives over the week).
Foods: "food" = the id from FOODS of the same food, by meaning, not spelling, in the same form (a sliced cold cut is the sliced one: "petto di pollo affettato", "fesa di tacchino affettata" = tacchino-fette; a branded product is the plain food it is, "Yogurt 0% Fage" = yogurt-greco, "Philadelphia" = spalmabile-light, but a product with no plain match, "Actimel", "budino proteico", is a newFood, never a different food; "fesa di tacchino" = tacchino; "pane comune"/"pane bianco" = pane; "fiocchi di avena" = avena; "frutta di stagione" or fruit not named = frutta-stagione; "verdura", "contorno di verdure", vegetables not named = verdura-stagione; "legumi" dry = legumi-secchi, cooked = the cooked legume). Only when FOODS has nothing like it: "food": null and "newFood" with an Italian name, "unit" and your best estimate of kcal, protein, carbs and fat per 100 g (or ml) from standard food composition tables (CREA, USDA); then say in "doubt" that the values are estimated.
Quantities in the food's unit (g or ml), weighed as the nutritionist means (pasta and rice dry, meat and fish raw unless written otherwise):
- grams or ml as written;
- pieces with the piece size from FOODS ("2 fette di pane" = 2 × 40 g, "1 uovo" = 55 g, "1 vasetto di yogurt greco" = 170 g); a piece FOODS has no size for: a usual weight, and say so in "doubt";
- "q.b.", "a piacere", "a volontà", no quantity: vegetables 200 g, fruit 150 g, oil 10 g, anything else a usual portion; say so in "doubt";
- a daily allowance ("olio 30 g al giorno", "pane 100 g al giorno"): split it across the meals it is meant for and say so in "doubt".
Equivalences of a single food ("pane 50 g oppure 2 fette biscottate", "Oppure : kiwi 125 g", "a scelta tra…"): keep the first in the items and list the others in the option's "notes", compact: "Oppure: kiwi 125 g · arance 160 g · …" (one line per food that has them). "notes" also holds the nutritionist's instructions for that meal (cooking, timing).
"source": the food's words as written, at most 40 characters. "doubt" (items and options): rare. One short sentence in ${lang} only when the person must check something: a quantity you had to guess because the document gives NO grams or ml for it ("q.b.", "a piacere", a piece with no weight) or a line you could not read. When the document writes the grams, there is nothing to check: null. Never about how you matched foods, cooked or raw weights, estimated values (the app marks those already), ids or field names: null for all of that.
"kcalPerDay": the daily kcal the plan states (a single number; the middle of a range), else null. "weeks": how long to follow it if written, else null. "name": the plan's title, else "Piano del nutrizionista" in ${lang}.
"explanation" in ${lang}: 2-4 short sentences addressed to the person, saying what you understood (meals, how many alternatives, days, anything estimated or approximated) and asking them to check it.
Reply with ONE JSON object only, no prose, in COMPACT form (no indentation, no line breaks) and leaving out every key whose value would be null ("newFood", "doubt", "notes", "food" when there is a "newFood"): the plan can be long. It matches:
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

// The same meal on several days of a menu, written more than once by the model: one option, its days merged.
type Out = z.infer<typeof planImportOutput>['plan']
function merge(plan: Out) {
  const key = (o: Out['options'][number]) => `${o.mealSlot}|${o.items.map((i) => `${i.food ?? norm(i.newFood?.name ?? '')}:${i.quantity}`).join(',')}`
  const first = new Map<string, number>()
  const to = plan.options.map((o, i) => first.get(key(o)) ?? (first.set(key(o), i), i))
  const kept = [...new Set(to)]
  const index = new Map(kept.map((old, i) => [old, i]))
  return {
    options: kept.map((i) => plan.options[i]!),
    schedule: plan.schedule.map((c) => ({ ...c, option: c.option < to.length ? index.get(to[c.option]!)! : c.option })),
  }
}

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

export function validatePlanImport(raw: z.infer<typeof planImportOutput>) {
  const out = { ...raw, plan: { ...raw.plan, ...merge(raw.plan) } }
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
          // The page marks it "Stimato": a note saying the same would be noise.
          doubt: null,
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
  // A day that points to a missing meal (or one of another kind) is dropped and filled below, not asked again.
  if (options.some((o) => !o.items.length)) problems.push({ fix: 'An option has no foods left.', note: coachText().problems.planEmptyOption })

  // A menu's week, with any meal it leaves without a day filled by that meal's options in turn (as with no days at all).
  const given = out.plan.schedule.filter((c) => !bad.includes(c))
  const schedule = [...given, ...spread(options).filter((c) => !given.some((g) => g.weekday === c.weekday && g.mealSlot === c.mealSlot))]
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
    // A week of a nutritionist's plan is long: room for all of it in one reply.
    { ...opts, thinking: false, maxTokens: 32000 },
  )
}

const run = (messages: ChatMessage[], request: string | null) =>
  startInBackground({ kind: 'piano_alimentare', origin: 'importazione', request, sent: messages }, () => generatePlanImport(messages))

// The chat follows an import like any other draft, in a conversation of its own: what the person asked, then a card for the draft.
function inChat(asked: string, p: { id: number }) {
  const chatId = newChat()
  db.insert(coachMessages).values({ userId: uid(), chatId, role: 'user', kind: 'action', content: asked }).run()
  db.insert(coachMessages)
    .values({ userId: uid(), chatId, role: 'assistant', kind: 'proposal', proposalId: p.id, content: coachText().planImportStarted })
    .run()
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
