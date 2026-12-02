import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { eq } from 'drizzle-orm'
import { app } from '@/server/app'
import { serverToday } from '@/server/profile'
import { db } from '@/server/db/client'
import { aiProposals, bodyWeights, coachMessages, exercises, mealOptions, plans, products, trainingPrograms, userProfile } from '@/server/db/schema'
import { extractJson } from '@/server/coach/llm'
import { buildMessages, generate } from '@/server/coach/proposals'
import { nutritionOutput, validateNutrition } from '@/server/coach/nutrition'

process.env.REGOLO_API_KEY = 'test'

const reply = (obj: unknown) => new Response(JSON.stringify({ choices: [{ message: { content: `Ecco:\n\`\`\`json\n${JSON.stringify(obj)}\n\`\`\`` } }] }))

let pollo: number

beforeEach(() => {
  db.insert(userProfile)
    .values({
      birthDate: '1990-01-01',
      sex: 'm',
      heightCm: 180,
      activityLevel: 'moderato',
      goal: 'mantenere',
      excludedFoods: 'tonno',
      trainingDaysPerWeek: 3,
      sessionMinutes: 45,
      trainingPlaces: ['casa'],
      equipmentByPlace: { casa: ['manubri'] },
    })
    .run()
  db.insert(bodyWeights).values({ date: '2026-10-30', weightKg: 80 }).run()
  db.insert(products).values({ name: 'Pasta', kcal: 350, protein: 12, carbs: 70, fat: 2 }).run()
  pollo = db.insert(products).values({ name: 'Petto di pollo', kcal: 110, protein: 23, carbs: 0, fat: 1.5 }).returning().get().id
  db.insert(products).values({ name: 'Yogurt greco', kcal: 97, protein: 9, carbs: 3, fat: 5, pieceLabel: 'vasetto', pieceSize: 170 }).run()
})

afterEach(() => {
  for (const t of [aiProposals, userProfile, bodyWeights, plans, trainingPrograms, products]) db.delete(t).run()
})

const meal = (mealSlot: string, name: string, items: [string, number][]) => ({ mealSlot, name, items: items.map(([food, quantity]) => ({ food, quantity })) })

describe('coach', () => {
  test('extractJson digs the object out of prose and fences', () => {
    expect(extractJson('blah {"a": {"b": "}"}} trailing')).toEqual({ a: { b: '}' } })
    expect(() => extractJson('no json here')).toThrow()
  })

  test('nutrition: retries on problems, then rescales options to the meal budgets', async () => {
    const bad = {
      explanation: 'x',
      plan: { name: 'P', slots: ['pranzo', 'cena'], options: [meal('pranzo', 'Pasta', [['boh', 100]])], schedule: [] },
    }
    const good = {
      explanation: 'Piano semplice.',
      plan: {
        name: 'Piano coach',
        slots: ['colazione', 'pranzo', 'cena'],
        options: [
          meal('colazione', 'Yogurt e avena', [
            ['yogurt-greco', 340],
            ['avena', 60],
          ]),
          meal('pranzo', 'Pasta e pollo', [
            ['pasta', 100],
            ['pollo', 150],
          ]),
          meal('cena', 'Pollo e pasta', [
            ['pollo', 250],
            ['pasta', 120],
          ]),
        ],
        schedule: [],
      },
      missingProducts: [{ name: 'Avena', why: 'colazione' }],
    }
    let calls = 0
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => reply(calls++ === 0 ? bad : good))
    const r = await generate('piano_alimentare', buildMessages('piano_alimentare', null, 'generazione'))
    // The retry tells the model what was wrong.
    const retryBody = JSON.parse((fetchSpy.mock.calls[1]![1] as RequestInit).body as string)
    expect(retryBody.messages.at(-1).content).toContain('Unknown food id(s): boh')
    fetchSpy.mockRestore()

    const d = r.draft as {
      budgets: Record<string, number>
      kcalTarget: number
      options: { mealSlot: string; totals: { kcal: number }; items: { quantity: number }[] }[]
      schedule: unknown[]
    }
    expect(r.attempts).toBeGreaterThanOrEqual(2)
    // Every option lands near its budget; yogurt stays in whole pots.
    for (const o of d.options) expect(Math.abs(o.totals.kcal - d.budgets[o.mealSlot]!)).toBeLessThan(d.budgets[o.mealSlot]! * 0.1)
    expect(d.options[0]!.items[0]!.quantity % 170).toBe(0)
    expect(d.schedule).toHaveLength(21)

    // The draft comes with its week's shopping list, by aisle, summing every scheduled meal.
    const row = db.insert(aiProposals).values({ userId: 1, kind: 'piano_alimentare', status: 'bozza', model: 'test', draft: r.draft }).returning().get()
    const shown = (await (await app.request(`/api/coach/proposals/${row.id}`)).json()) as {
      shopping: { meals: number; aisles: { name: string; lines: { name: string; need: number }[] }[] }
    }
    expect(shown.shopping.meals).toBe(21)
    const lines = shown.shopping.aisles.flatMap((a) => a.lines)
    const yogurt = lines.find((l) => l.name.startsWith('Yogurt'))!
    const perPortion = d.options.find((o) => o.mealSlot === 'colazione')!.items[0]!.quantity
    expect(yogurt.need).toBe(perPortion * 7)
  })

  test('nutrition: a week needs several options per main meal, and no same lunch/dinner two days in a row', async () => {
    const one = {
      explanation: 'x',
      plan: {
        name: 'P',
        slots: ['pranzo'],
        options: [
          meal('pranzo', 'Pasta e pollo', [
            ['pasta', 100],
            ['pollo', 150],
          ]),
        ],
        schedule: [],
      },
    }
    const week = {
      explanation: 'Settimana varia.',
      plan: {
        name: 'Settimana',
        slots: ['pranzo'],
        options: ['A', 'B', 'C', 'D'].map((n) =>
          meal('pranzo', `Pranzo ${n}`, [
            ['pasta', 100],
            ['pollo', 150],
          ]),
        ),
        // The model repeats option 0 on Monday and Tuesday: the app moves Tuesday on.
        schedule: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, mealSlot: 'pranzo', option: weekday === 2 ? 0 : (weekday - 1) % 4 })),
      },
    }
    let calls = 0
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => reply(calls++ === 0 ? one : week))
    const r = await generate('piano_alimentare', buildMessages('piano_alimentare', null, 'generazione'))
    const retryBody = JSON.parse((fetchSpy.mock.calls[1]![1] as RequestInit).body as string)
    fetchSpy.mockRestore()
    expect(retryBody.messages.at(-1).content).toContain('at least 4 different')
    const d = r.draft as { schedule: { weekday: number; option: number }[] }
    const byDay = d.schedule.sort((a, b) => a.weekday - b.weekday).map((c) => c.option)
    expect(byDay).toHaveLength(7)
    for (let i = 1; i < 7; i++) expect(byDay[i]).not.toBe(byDay[i - 1])
  })

  test('nutrition: the same food in two main meals of a day goes back to the model, snacks may repeat', async () => {
    const twice = (slots: ['pranzo', 'cena'] | ['spuntino', 'merenda']) => ({
      explanation: 'x',
      plan: {
        name: 'P',
        slots,
        options: [meal(slots[0], 'Pollo', [['pollo', 170]]), meal(slots[1], 'Ancora pollo', [['pollo', 170]])],
      },
    })
    const retryFor = async (plan: unknown) => {
      const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => reply(plan))
      await generate('piano_alimentare', buildMessages('piano_alimentare', null, 'generazione'))
      const retryBody = JSON.parse((fetchSpy.mock.calls[1]![1] as RequestInit).body as string)
      fetchSpy.mockRestore()
      return retryBody.messages.at(-1).content as string
    }
    expect(await retryFor(twice(['pranzo', 'cena']))).toContain('"Petto di pollo" in pranzo and cena')
    expect(await retryFor(twice(['spuntino', 'merenda']))).not.toContain('The same food appears')
  })

  test('nutrition: fruit and vegetables must be in season', () => {
    const plan = (food: string) => ({
      explanation: 'x',
      plan: {
        name: 'P',
        slots: ['pranzo' as const],
        options: [
          meal('pranzo', 'Pasta e verdura', [
            ['pasta', 80],
            ['pollo', 150],
            [food, 150],
          ]),
        ],
        schedule: [],
      },
      missingProducts: [],
    })
    const targets = { bmr: 1800, tdee: 2500, kcalTarget: 2200, protein: 150, carbs: 250, fat: 70 }
    // Tomatoes in November: back to the model. Pumpkin in November: fine; tomatoes in July: fine.
    expect(
      validateNutrition(nutritionOutput.parse(plan('pomodori')), targets, null, 11)
        .problems.map((p) => p.fix)
        .join(),
    ).toContain('Out of season in novembre: Pomodori')
    expect(
      validateNutrition(nutritionOutput.parse(plan('zucca')), targets, null, 11)
        .problems.map((p) => p.fix)
        .join(),
    ).not.toContain('Out of season')
    expect(
      validateNutrition(nutritionOutput.parse(plan('pomodori')), targets, null, 7)
        .problems.map((p) => p.fix)
        .join(),
    ).not.toContain('Out of season')
    expect(validateNutrition(nutritionOutput.parse(plan('zucca')), targets, null, 11).draft.season).toBe('autunno · novembre')
  })

  test('nutrition: a short shopping list, one version of each food', () => {
    const targets = { bmr: 1800, tdee: 2500, kcalTarget: 2200, protein: 150, carbs: 250, fat: 70 }
    const plan = (lunch: string, dinner: string) =>
      nutritionOutput.parse({
        explanation: 'x',
        plan: {
          name: 'P',
          slots: ['pranzo', 'cena'],
          options: [
            meal('pranzo', 'Riso e pollo', [
              [lunch, 80],
              ['pollo', 150],
            ]),
            meal('cena', 'Riso e salmone', [
              [dinner, 80],
              ['salmone', 150],
            ]),
          ],
          schedule: [],
        },
      })
    expect(
      validateNutrition(plan('riso', 'riso-basmati'), targets, null, 11)
        .problems.map((p) => p.fix)
        .join(),
    ).toContain('"Riso" and "Riso basmati": pick one')
    expect(
      validateNutrition(plan('riso', 'riso'), targets, null, 11)
        .problems.map((p) => p.fix)
        .join(),
    ).not.toContain('pick one')

    const many = nutritionOutput.parse({
      explanation: 'x',
      plan: {
        name: 'P',
        slots: ['pranzo'],
        options: ['pasta', 'farro', 'orzo', 'quinoa', 'couscous', 'gnocchi', 'patate', 'pane', 'piadina', 'gallette', 'avena', 'polenta'].map((carb) =>
          meal('pranzo', carb, [
            [carb, 80],
            [carb === 'pasta' ? 'pollo' : carb === 'farro' ? 'ceci' : 'tofu', 100],
            [
              carb === 'orzo'
                ? 'zucchine'
                : carb === 'quinoa'
                  ? 'spinaci'
                  : carb === 'couscous'
                    ? 'carote'
                    : carb === 'gnocchi'
                      ? 'broccoli'
                      : carb === 'patate'
                        ? 'zucca'
                        : carb === 'pane'
                          ? 'funghi'
                          : carb === 'piadina'
                            ? 'rucola'
                            : carb === 'gallette'
                              ? 'mandorle'
                              : carb === 'avena'
                                ? 'noci'
                                : 'finocchi',
              100,
            ],
          ]),
        ),
        schedule: [],
      },
    })
    expect(
      validateNutrition(many, targets, null, 11)
        .problems.map((p) => p.fix)
        .join(),
    ).toContain('Aisle "Pane, pasta e cereali" has 12 different foods, at most 5')
  })

  test('nutrition: excluded foods are a problem for the model to fix', async () => {
    db.insert(products).values({ name: 'Tonno al naturale', kcal: 103, protein: 24, carbs: 0, fat: 1 }).run()
    const withTuna = {
      explanation: 'x',
      plan: {
        name: 'P',
        slots: ['pranzo'],
        options: [
          meal('pranzo', 'Tonno', [
            ['tonno-naturale', 300],
            ['pasta', 200],
          ]),
        ],
        schedule: [],
      },
    }
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => reply(withTuna))
    const r = await generate('piano_alimentare', buildMessages('piano_alimentare', null, 'generazione'))
    fetchSpy.mockRestore()
    // Still unresolved after the retries: the draft is shown with the problem as a warning.
    expect(r.attempts).toBe(3)
    expect(r.warnings.join()).toContain('**Tonno al naturale**, che hai escluso')
  })

  test('training: equipment and time limits are enforced', async () => {
    const id = (name: string) => db.select().from(exercises).where(eq(exercises.name, name)).get()!.id
    const out = {
      explanation: 'x',
      program: {
        name: 'Casa',
        days: [
          {
            name: 'A',
            weekday: 1,
            exercises: [
              { exerciseId: id('Squat con bilanciere'), sets: 3, repsMin: 8, repsMax: 10, restSec: 90 },
              { exerciseId: id('Goblet squat'), sets: 3, repsMin: 8, repsMax: 12, restSec: 90 },
            ],
          },
        ],
      },
    }
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => reply(out))
    const r = await generate('scheda', buildMessages('scheda', null, 'generazione'))
    fetchSpy.mockRestore()
    expect(r.warnings.join()).toContain('bilanciere')
  })

  test('a provider that never answers: the generation fails at its deadline instead of hanging', async () => {
    // Like a stalled connection: nothing comes back until the request is aborted.
    const hang = (_: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason as Error)))
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(hang as typeof fetch)
    const started = Date.now()
    const err = await generate('scheda', buildMessages('scheda', null, 'generazione'), { timeoutMs: 1500 }).catch((e: Error) => e)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    fetchSpy.mockRestore()
    expect((err as Error).message).toContain('non ha risposto')
    expect(Date.now() - started).toBeLessThan(3000)
  })

  test('API: async proposal, approve creates and activates the plan', async () => {
    const good = {
      explanation: 'ok',
      plan: {
        name: 'Dal coach',
        weeks: 6,
        slots: ['pranzo', 'cena'],
        options: [
          {
            ...meal('pranzo', 'A', [
              ['pasta', 100],
              ['pollo', 200],
            ]),
            prep: 'Cuoci la pasta.\nRosola il pollo.',
          },
          meal('cena', 'B', [
            ['pollo', 250],
            ['pasta', 120],
          ]),
        ],
      },
    }
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => reply(good))
    const res = await app.request('/api/coach/proposals', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'piano_alimentare', request: 'pranzi veloci' }),
    })
    expect(res.status).toBe(202)
    const { id } = (await res.json()) as { id: number }
    let p = { status: 'in_corso' }
    for (let i = 0; i < 50 && p.status === 'in_corso'; i++) {
      await Bun.sleep(10)
      p = (await (await app.request(`/api/coach/proposals/${id}`)).json()) as typeof p
    }
    fetchSpy.mockRestore()
    expect(p).toMatchObject({ status: 'bozza', request: 'pranzi veloci', explanation: 'ok' })
    // The request sent to the provider is recorded and mentions the user's words.
    expect(JSON.stringify((p as unknown as { sent: unknown }).sent)).toContain('pranzi veloci')

    const approved = (await (await app.request(`/api/coach/proposals/${id}/approve`, { method: 'POST' })).json()) as { appliedId: number }
    const plan = db.select().from(plans).where(eq(plans.id, approved.appliedId)).get()!
    // The coach says how long to follow it; it starts today.
    expect(plan).toMatchObject({ name: 'Dal coach', isActive: true, weeks: 6, activeSince: serverToday() })
    // The preparation travels with the dish into the plan.
    expect(db.select().from(mealOptions).where(eq(mealOptions.name, 'A')).get()!.prep).toBe('Cuoci la pasta.\nRosola il pollo.')
    // Foods become products on approval: an existing product with the same name is reused…
    expect(
      db
        .select()
        .from(products)
        .where(eq(products.name, 'Petto di pollo'))
        .all()
        .map((x) => x.id),
    ).toEqual([pollo])
    // …a new one gets the reference values.
    expect(db.select().from(products).where(eq(products.name, 'Pasta di semola')).get()).toMatchObject({ kcal: 353, protein: 12.5, baseUnit: 'g' })
    expect((await app.request(`/api/coach/proposals/${id}/approve`, { method: 'POST' })).status).toBe(409)
  })
})

describe('coach retry', () => {
  test('a failed draft can be asked again: new draft, old one discarded, chat card follows the new one', async () => {
    const good = {
      explanation: 'ok',
      plan: {
        name: 'Dal coach',
        slots: ['pranzo', 'cena'],
        options: [
          meal('pranzo', 'A', [
            ['pasta', 100],
            ['pollo', 200],
          ]),
          meal('cena', 'B', [
            ['pollo', 250],
            ['pasta', 120],
          ]),
        ],
      },
    }
    const poll = async (id: number) => {
      let p = { status: 'in_corso' } as { status: string; error?: string }
      for (let i = 0; i < 50 && p.status === 'in_corso'; i++) {
        await Bun.sleep(10)
        p = (await (await app.request(`/api/coach/proposals/${id}`)).json()) as typeof p
      }
      return p
    }
    // A draft that failed (provider down), with its card in the chat…
    const failed = db
      .insert(aiProposals)
      .values({ kind: 'piano_alimentare', model: 'm', status: 'errore', error: 'giù', request: 'pranzi veloci' })
      .returning()
      .get()
    db.insert(coachMessages).values({ role: 'assistant', kind: 'proposal', proposalId: failed.id, content: 'Ho avviato la bozza' }).run()
    // …and "Riprova" when the provider is back.
    const spy = spyOn(globalThis, 'fetch').mockImplementation(async () => reply(good))
    const res = await app.request(`/api/coach/proposals/${failed.id}/retry`, { method: 'POST' })
    expect(res.status).toBe(202)
    const fresh = (await res.json()) as { id: number; request: string }
    expect(fresh.request).toBe('pranzi veloci')
    expect(await poll(fresh.id)).toMatchObject({ status: 'bozza' })
    spy.mockRestore()

    expect(db.select().from(aiProposals).where(eq(aiProposals.id, failed.id)).get()!.status).toBe('scartata')
    expect(db.select().from(coachMessages).get()!.proposalId).toBe(fresh.id)
    // Only failed drafts can be retried.
    expect((await app.request(`/api/coach/proposals/${fresh.id}/retry`, { method: 'POST' })).status).toBe(409)
    db.delete(coachMessages).run()
  })
})

describe('coach training versions', () => {
  test('overlapping versions of the same exercise are sent back to the model', async () => {
    const run = db.select().from(exercises).where(eq(exercises.name, 'Corsa — fondo lento')).get()!.id
    const out = {
      explanation: 'x',
      program: {
        name: 'Corsa',
        days: [
          {
            name: 'A',
            weekday: 1,
            exercises: [
              { exerciseId: run, durationMin: 15, minLevel: 1, maxLevel: 3 },
              { exerciseId: run, durationMin: 10, minLevel: 3, maxLevel: 3 },
            ],
          },
        ],
      },
    }
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => reply(out))
    const r = await generate('scheda', buildMessages('scheda', null, 'generazione'))
    fetchSpy.mockRestore()
    expect(r.attempts).toBe(3)
    expect(r.warnings.join()).toContain('compare due volte')
  })
})
