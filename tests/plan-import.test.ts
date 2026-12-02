import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { and, eq } from 'drizzle-orm'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { aiCalls, aiProposals, bodyWeights, coachMessages, mealOptions, planSchedule, plans, products, userProfile } from '@/server/db/schema'
import { generatePlanImport, planImportMessages } from '@/server/coach/plan-import'
import type { NutritionDraft } from '@/server/coach/nutrition'
import { profileSnapshot } from '@/server/profile'

process.env.REGOLO_API_KEY = 'test'

const req = (method: string, path: string, body?: unknown) =>
  app.request(`/api${path}`, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
const json = async <T>(r: Response | Promise<Response>) => (await (await r).json()) as T
const reply = (obj: unknown) => new Response(JSON.stringify({ choices: [{ message: { content: `\`\`\`json\n${JSON.stringify(obj)}\n\`\`\`` } }] }))

const TEXT = `PIANO ALIMENTARE - 1500 kcal
COLAZIONE: yogurt greco 170 g + fiocchi d'avena 40 g, oppure 2 fette biscottate con marmellata
PRANZO: pasta 70 g con pomodoro, verdura a piacere
CENA: pollo 150 g, verdura a piacere, pane di kamut 50 g`

// What a good copy of TEXT looks like: two breakfasts, one lunch, one dinner with a food the table lacks.
const copy = () => ({
  explanation: 'Ho trovato 3 pasti.',
  plan: {
    name: 'Piano del nutrizionista',
    weeks: 6,
    kcalPerDay: 1500,
    options: [
      {
        mealSlot: 'colazione',
        name: 'Yogurt e avena',
        notes: null,
        doubt: null,
        items: [
          { source: 'yogurt greco 170 g', food: 'yogurt-greco', quantity: 170 },
          { source: "fiocchi d'avena 40 g", food: 'avena', quantity: 40 },
        ],
      },
      {
        mealSlot: 'colazione',
        name: 'Fette biscottate e marmellata',
        notes: null,
        doubt: null,
        items: [
          { source: '2 fette biscottate', food: 'fette-biscottate', quantity: 20 },
          { source: 'marmellata', food: 'marmellata', quantity: 20, doubt: 'Quantità non scritta: 20 g.' },
        ],
      },
      {
        mealSlot: 'pranzo',
        name: 'Pasta al pomodoro',
        notes: null,
        doubt: null,
        items: [
          { source: 'pasta 70 g', food: 'pasta', quantity: 70 },
          { source: 'verdura a piacere', food: 'verdura-stagione', quantity: 200, doubt: 'A piacere: 200 g.' },
        ],
      },
      {
        mealSlot: 'cena',
        name: 'Pollo con pane di kamut',
        notes: null,
        doubt: null,
        items: [
          { source: 'pollo 150 g', food: 'pollo', quantity: 150 },
          { source: 'pane di kamut 50 g', food: null, newFood: { name: 'Pane di kamut', unit: 'g', kcal: 260, protein: 11, carbs: 50, fat: 2 }, quantity: 50 },
        ],
      },
    ],
    schedule: [],
  },
})

async function settled(id: number) {
  for (let i = 0; i < 50; i++) {
    const p = db.select().from(aiProposals).where(eq(aiProposals.id, id)).get()!
    if (p.status !== 'in_corso') return p
    await Bun.sleep(10)
  }
  throw new Error('still running')
}

beforeEach(() => {
  db.insert(userProfile).values({ birthDate: '1990-01-01', sex: 'm', heightCm: 180, goal: 'mantenere' }).run()
  db.insert(bodyWeights).values({ date: '2026-11-01', weightKg: 80 }).run()
})

afterEach(() => {
  for (const t of [coachMessages, aiProposals, aiCalls, planSchedule, mealOptions, plans, products, bodyWeights, userProfile]) db.delete(t).run()
})

describe('importing the nutritionist’s meal plan', () => {
  test('the prompt carries the text, every food of the table and the person’s note', () => {
    const [system, user] = planImportMessages(TEXT, 'Il martedì pranzo fuori')
    expect(system!.content).toContain('TRANSCRIBE')
    expect(user!.content).toContain('fiocchi d')
    expect(user!.content).toContain('Il martedì pranzo fuori')
    // Out-of-season produce and the stand-ins for "frutta/verdura di stagione" are in the table too.
    expect(user!.content).toContain('verdura-stagione | Verdura di stagione')
    expect(user!.content).toContain('anguria | Anguria')
  })

  test('a copy: table foods, an estimated one, alternatives spread over the week, the plan’s kcal', async () => {
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => reply(copy()))
    const r = await generatePlanImport(planImportMessages(TEXT, null))
    fetchSpy.mockRestore()
    const d = r.draft as NutritionDraft
    expect(d).toMatchObject({ imported: true, name: 'Piano del nutrizionista', weeks: 6, dietitianKcal: 1500, slots: ['colazione', 'pranzo', 'cena'] })
    expect(d.newFoods).toEqual([{ key: 'pane di kamut', name: 'Pane di kamut', unit: 'g', kcal: 260, protein: 11, carbs: 50, fat: 2 }])
    // The estimated food says so where the person checks it.
    expect(d.options[3]!.items[1]).toMatchObject({ newFood: 'pane di kamut', quantity: 50, doubt: expect.stringContaining('stimati') })
    expect(d.options[3]!.totals.kcal).toBeCloseTo(150 + 130, 0)
    // No days in the plan: the two breakfasts take turns, the single lunch and dinner every day.
    const breakfast = d.schedule.filter((c) => c.mealSlot === 'colazione').map((c) => c.option)
    expect(breakfast).toEqual([0, 1, 0, 1, 0, 1, 0])
    expect(d.schedule.filter((c) => c.mealSlot === 'cena')).toHaveLength(7)
  })

  test('an unknown food id goes back to the model to fix', async () => {
    const bad = copy()
    bad.plan.options[0]!.items[0]!.food = 'yogurt-di-capra'
    let calls = 0
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => reply(calls++ === 0 ? bad : copy()))
    const r = await generatePlanImport(planImportMessages(TEXT, null))
    const retry = JSON.parse((fetchSpy.mock.calls[1]![1] as RequestInit).body as string) as { messages: { content: string }[] }
    fetchSpy.mockRestore()
    expect(r.attempts).toBe(2)
    expect(retry.messages.at(-1)!.content).toContain('yogurt-di-capra')
  })

  test('from the text to the active plan, with a correction and the nutritionist’s target', async () => {
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => reply(copy()))
    const started = await req('POST', '/coach/import/plan', { text: TEXT })
    expect(started.status).toBe(202)
    const first = await settled(((await started.json()) as { id: number }).id)
    expect(first).toMatchObject({ status: 'bozza', origin: 'importazione', kind: 'piano_alimentare' })
    expect(db.select().from(coachMessages).where(eq(coachMessages.userId, 1)).all()[0]!.content).toBe('Importa il piano del nutrizionista')

    // "No, it's not right": the same conversation plus the correction.
    const fixed = copy()
    fixed.plan.options[0]!.items[1]!.quantity = 50
    fetchSpy.mockImplementation(async () => reply(fixed))
    const corrected = await json<{ id: number }>(req('POST', `/coach/proposals/${first.id}/correct`, { message: 'L’avena è 50 g' }))
    const second = await settled(corrected.id)
    const lastCall = JSON.parse((fetchSpy.mock.calls.at(-1)![1] as RequestInit).body as string) as { messages: { content: string }[] }
    fetchSpy.mockRestore()
    expect(lastCall.messages.at(-1)!.content).toContain('L’avena è 50 g')
    expect(db.select().from(aiProposals).where(eq(aiProposals.id, first.id)).get()!.status).toBe('scartata')

    // "Yes", with the nutritionist's 1500 kcal as the target: the plan is active, the estimated food a product.
    const before = profileSnapshot().base!.kcalTarget
    const approved = await json<{ appliedId: number }>(req('POST', `/coach/proposals/${second.id}/approve?target=dietitian`))
    const plan = db.select().from(plans).where(eq(plans.id, approved.appliedId)).get()!
    expect(plan).toMatchObject({ name: 'Piano del nutrizionista', isActive: true, weeks: 6 })
    expect(
      db
        .select()
        .from(products)
        .where(and(eq(products.userId, 1), eq(products.name, 'Pane di kamut')))
        .get(),
    ).toMatchObject({ kcal: 260, protein: 11 })
    expect(db.select().from(mealOptions).where(eq(mealOptions.planId, plan.id)).all()).toHaveLength(4)
    expect(db.select().from(planSchedule).where(eq(planSchedule.planId, plan.id)).all()).toHaveLength(21)
    expect(db.select().from(userProfile).get()!.kcalAdjustment).toBe(Math.round(1500 - before))
  })

  test('approving without the nutritionist’s target leaves the target alone', async () => {
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => reply(copy()))
    const started = await json<{ id: number }>(req('POST', '/coach/import/plan', { text: TEXT }))
    const p = await settled(started.id)
    fetchSpy.mockRestore()
    await req('POST', `/coach/proposals/${p.id}/approve`)
    expect(db.select().from(userProfile).get()!.kcalAdjustment ?? 0).toBe(0)
  })

  test('photos of a meal plan are read as a meal plan', async () => {
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'NONE' } }] })))
    const r = await req('POST', '/coach/import/read', { images: ['data:image/png;base64,AAAA'], kind: 'plan' })
    const sent = JSON.parse((fetchSpy.mock.calls[0]![1] as RequestInit).body as string) as { messages: { content: { text?: string }[] }[] }
    fetchSpy.mockRestore()
    expect(sent.messages[1]!.content[0]!.text).toBe('Write out this meal plan.')
    expect(((await r.json()) as { error: string }).error).toContain('piano alimentare leggibile')
  })
})
