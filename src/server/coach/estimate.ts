import { z } from 'zod'
import { db } from '../db/client'
import { aiCalls } from '../db/schema'
import { CoachError, chat, extractJson } from './llm'
import { uid } from '../auth/user'

// "Descrivi": a meal with no label (a restaurant, a friend's dinner) described in words, estimated
// dish by dish. One short call, no thinking; the user reviews every line before it is logged.
const SYSTEM = `You estimate the nutrition of a meal the user describes in Italian, usually eaten at a restaurant in Italy.
Return ONLY a JSON object: {"items": [{"label": string, "portion": string, "kcal": number, "protein": number, "carbs": number, "fat": number}], "note": string}
Rules:
- One item per dish or drink mentioned, in the order given. "label" = short Italian dish name; "portion" = the portion you assumed, in Italian (e.g. "1 piatto, ~350 g", "1 calice, 150 ml").
- Assume real restaurant portions and cooking (olive oil, butter, frying), not diet portions. When unsure, round up, never down: an underestimate hides a day over target.
- If the user gives a quantity, use it exactly ("mezza porzione", "due fette"). Shared amounts are divided by the people sharing: "mezzo litro di vino in due" = 250 ml for the user, "una bottiglia in tre" = 250 ml. Write the resulting amount in "portion".
- Alcohol: count its kcal (7 kcal/g) in "kcal"; protein/carbs/fat may then not add up to kcal, that is fine.
- Grams for macros, whole numbers or one decimal. At most 15 items.
- "note": one short Italian sentence on the biggest uncertainty (e.g. how much oil), or "" if none.
- If the text is not food, return {"items": [], "note": "<why, in Italian>"}.`

const n = (max: number) => z.coerce.number().min(0).max(max)
const output = z.object({
  items: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(80),
        portion: z.string().trim().max(80).default(''),
        kcal: n(3000),
        protein: n(300),
        carbs: n(500),
        fat: n(300),
      }),
    )
    .max(15),
  note: z.string().default(''),
})
export type MealEstimate = z.infer<typeof output>

const r1 = (x: number) => Math.round(x * 10) / 10

export async function estimateMeal(text: string, fetchFn?: typeof fetch): Promise<MealEstimate> {
  db.insert(aiCalls).values({ userId: uid(), kind: 'stima_pasto' }).run()
  const reply = await chat(
    [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: text },
    ],
    { maxTokens: 1500, thinking: false, timeoutMs: 60_000, fetchFn },
  )
  const parsed = output.safeParse(extractJson(reply))
  if (!parsed.success) throw new CoachError('Stima non valida dal modello: riprova')
  return {
    note: parsed.data.note,
    items: parsed.data.items.map((i) => ({ ...i, kcal: Math.round(i.kcal), protein: r1(i.protein), carbs: r1(i.carbs), fat: r1(i.fat) })),
  }
}
