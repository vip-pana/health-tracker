import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { aiCalls, aiProposals, bodyWeights, coachChats, coachMessages, diaryEntries, userProfile } from '@/server/db/schema'
import { serverToday } from '@/server/profile'
import { addDays } from '@/shared/nutrition'
import type { ChatMeal } from '@/server/coach/chat'

process.env.REGOLO_API_KEY = 'test'

const req = (method: string, path: string, body?: unknown) =>
  app.request(`/api${path}`, {
    method,
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  })

const ESTIMATE = {
  items: [
    { label: 'Pasta al tonno', portion: '80 g di pasta, 1 scatoletta', kcal: 520.4, protein: 34.26, carbs: 62, fat: 12 },
    { label: 'Insalata', portion: '1 ciotola', kcal: 90, protein: 2, carbs: 6, fat: 7 },
  ],
  note: 'Olio stimato: 1 cucchiaio',
}

// The model's replies in order: the chat's, then (when the chat asked for a meal) the estimate's.
let replies: string[] = []
let fetchSpy: ReturnType<typeof spyOn>
beforeEach(() => {
  db.insert(userProfile).values({ birthDate: '1990-01-01', sex: 'm', heightCm: 180 }).run()
  db.insert(bodyWeights).values({ date: '2026-10-30', weightKg: 80 }).run()
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(
    async () => new Response(JSON.stringify({ choices: [{ message: { content: replies.shift() ?? 'Ok.' } }] })),
  )
})
afterEach(() => {
  fetchSpy.mockRestore()
  for (const t of [coachMessages, coachChats, aiProposals, aiCalls, diaryEntries, userProfile, bodyWeights]) db.delete(t).run()
})

type Message = { id: number; kind: string; data: unknown; content: string }

async function tell(message: string) {
  await (await req('POST', '/coach/chat', { message })).text()
  return (await (await req('GET', '/coach/chat')).json()) as Message[]
}

describe('meals from the chat', () => {
  test('"I ate…" becomes a meal card estimated dish by dish; nothing is logged until the user adds it', async () => {
    const today = serverToday()
    replies = [
      `Ecco il pranzo, controllalo e aggiungilo.\nAZIONE: {"kind": "pasto", "date": "${today}", "slot": "pranzo", "text": "80 g di pasta al tonno e un'insalata"}`,
      JSON.stringify(ESTIMATE),
    ]
    const messages = await tell('ho mangiato 80 g di pasta al tonno e un’insalata, segnalo a pranzo')
    const card = messages.find((m) => m.kind === 'meal')!
    const meal = card.data as ChatMeal
    expect(meal).toMatchObject({ date: today, slot: 'pranzo', logged: false, error: null })
    expect(meal.items.map((i) => [i.label, i.kcal, i.protein])).toEqual([
      ['Pasta al tonno', 520, 34.3],
      ['Insalata', 90, 2],
    ])
    expect(card.content).toContain('~610 kcal')
    // The chat reply and the estimate: two calls against the daily cap. The diary is untouched.
    expect(
      db
        .select()
        .from(aiCalls)
        .all()
        .map((c) => c.kind),
    ).toEqual(['chat', 'stima_pasto'])
    expect(db.select().from(diaryEntries).all()).toHaveLength(0)
    // The chat list says a meal waits there, with the last message and when.
    type Chat = { mealsToAdd: number; preview: string; lastAt: number }
    const chats = async () => ((await (await req('GET', '/coach/chats')).json()) as Chat[])[0]!
    expect(await chats()).toMatchObject({ mealsToAdd: 1, preview: card.content })
    expect((await chats()).lastAt).toBeGreaterThan(0)

    // "Aggiungi" with the lines the user checked (one dropped, one changed): diary and card in one step.
    const items = [{ ...meal.items[0]!, kcal: 480 }]
    const after = await req('POST', `/coach/chat/${card.id}/log-meal`, { slot: 'cena', items })
    expect(after.status).toBe(200)
    const logged = ((await after.json()) as Message[]).find((m) => m.id === card.id)!
    expect(logged.data).toMatchObject({ logged: true, slot: 'cena', items: [{ kcal: 480 }] })
    expect(logged.content).toContain('aggiunto')
    expect((await chats()).mealsToAdd).toBe(0)
    expect(db.select().from(diaryEntries).all()).toMatchObject([{ date: today, mealSlot: 'cena', kind: 'quick', kcal: 480, estimated: true }])
    // Once only: a second tap (or a resend after a lost answer) logs nothing more.
    expect((await req('POST', `/coach/chat/${card.id}/log-meal`, { slot: 'cena', items })).status).toBe(404)
    expect(db.select().from(diaryEntries).all()).toHaveLength(1)
  })

  test('a day in the future or long ago is brought back within the last week', async () => {
    const today = serverToday()
    replies = [`Ok.\nAZIONE: {"kind": "pasto", "date": "${addDays(today, 3)}", "slot": "cena", "text": "pizza"}`, JSON.stringify(ESTIMATE)]
    expect(((await tell('pizza')).find((m) => m.kind === 'meal')!.data as ChatMeal).date).toBe(today)
    replies = [`Ok.\nAZIONE: {"kind": "pasto", "date": "${addDays(today, -30)}", "slot": "cena", "text": "pizza"}`, JSON.stringify(ESTIMATE)]
    const all = await tell('pizza di un mese fa')
    expect((all.filter((m) => m.kind === 'meal').at(-1)!.data as ChatMeal).date).toBe(addDays(today, -7))
  })

  test('a bad estimate still leaves a card, with the reason and nothing to add', async () => {
    replies = [`Ok.\nAZIONE: {"kind": "pasto", "date": "${serverToday()}", "slot": "cena", "text": "qualcosa"}`, 'non so']
    const meal = (await tell('ho mangiato qualcosa')).find((m) => m.kind === 'meal')!.data as ChatMeal
    expect(meal).toMatchObject({ items: [], error: 'estimate_failed', logged: false })
  })

  test('a plain answer adds no card; a card of another kind cannot be marked as a meal', async () => {
    replies = ['Una mela ha circa 50 kcal.']
    const messages = await tell('quante kcal ha una mela?')
    expect(messages.some((m) => m.kind === 'meal')).toBe(false)
    const text = messages.find((m) => m.kind === 'text' && m.content.startsWith('Una mela'))!
    const items = [{ label: 'Mela', portion: '1', kcal: 50, protein: 0, carbs: 12, fat: 0 }]
    expect((await req('POST', `/coach/chat/${text.id}/log-meal`, { slot: 'merenda', items })).status).toBe(404)
  })
})
