import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { aiCalls, aiProposals, bodyWeights, coachChats, coachMessages, userProfile } from '@/server/db/schema'
import { COACH_LIMITS } from '@/server/coach/limits'

process.env.REGOLO_API_KEY = 'test'

const post = (path: string, body: unknown) =>
  app.request(`/api/coach${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

// The provider never answers during these tests: proposals stay "in_corso".
let fetchSpy: ReturnType<typeof spyOn>

beforeEach(() => {
  db.insert(userProfile).values({ birthDate: '1990-01-01', sex: 'm', heightCm: 180 }).run()
  db.insert(bodyWeights).values({ date: '2026-10-30', weightKg: 80 }).run()
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => {}))
})

afterEach(() => {
  fetchSpy.mockRestore()
  for (const t of [coachMessages, coachChats, aiProposals, aiCalls, userProfile, bodyWeights]) db.delete(t).run()
})

describe('coach limits', () => {
  test('one generation at a time: reviews and new proposals wait for the running one', async () => {
    expect((await post('/review', { kinds: ['piano_alimentare', 'scheda'] })).status).toBe(202)
    const again = await post('/review', { kinds: ['scheda'] })
    expect(again.status).toBe(429)
    expect(await again.json()).toEqual({ error: 'coach_busy' })
    expect((await post('/proposals', { kind: 'scheda' })).status).toBe(429)
    expect(db.select().from(aiProposals).all()).toHaveLength(2)

    // Once nothing is running, it goes through again.
    db.update(aiProposals).set({ status: 'bozza' }).run()
    expect((await post('/proposals', { kind: 'scheda' })).status).toBe(202)
  })

  test('daily cap on proposals', async () => {
    const rows = Array.from({ length: COACH_LIMITS.proposalsPerDay - 1 }, () => ({ kind: 'scheda' as const, model: 'm', status: 'bozza' as const }))
    db.insert(aiProposals).values(rows).run()
    // One left: a review of both would exceed the cap.
    expect(await (await post('/review', { kinds: ['piano_alimentare', 'scheda'] })).json()).toEqual({ error: 'coach_daily_limit' })
    expect((await post('/proposals', { kind: 'scheda' })).status).toBe(202)
  })

  test('daily cap on chat; accepting a chat suggestion waits while a draft is running', async () => {
    db.insert(aiProposals).values({ kind: 'scheda', model: 'm', status: 'in_corso' }).run()
    fetchSpy.mockImplementation(
      async () => new Response(JSON.stringify({ choices: [{ message: { content: 'Ok.\nAZIONE: {"kind":"scheda","request":"meno squat"}' } }] })),
    )
    await post('/chat', { message: 'cambia la scheda' })
    const suggestion = db
      .select()
      .from(coachMessages)
      .all()
      .find((m) => m.kind === 'suggestion')!
    expect(await (await post(`/chat/${suggestion.id}/accept`, {})).json()).toEqual({ error: 'coach_busy' })
    expect(db.select().from(aiProposals).all()).toHaveLength(1)

    db.insert(aiCalls)
      .values(Array.from({ length: COACH_LIMITS.chatPerDay - 1 }, () => ({ kind: 'chat' as const })))
      .run()
    const blocked = await post('/chat', { message: 'ancora' })
    expect(blocked.status).toBe(429)
    expect(await blocked.json()).toEqual({ error: 'coach_chat_limit' })
  })

  test('deleting a chat does not reset the daily cap (it is counted apart from the messages)', async () => {
    fetchSpy.mockImplementation(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'Ok.' } }] })))
    db.insert(aiCalls)
      .values(Array.from({ length: COACH_LIMITS.chatPerDay }, () => ({ kind: 'chat' as const })))
      .run()
    const chat = db.insert(coachChats).values({}).returning().get()
    db.insert(coachMessages).values({ chatId: chat.id, role: 'user', content: 'ciao' }).run()
    expect((await app.request(`/api/coach/chats/${chat.id}`, { method: 'DELETE' })).status).toBe(200)
    expect(await (await post('/chat', { message: 'di nuovo' })).json()).toEqual({ error: 'coach_chat_limit' })
  })

  test('a ceiling for the whole app: other users’ calls count too', async () => {
    db.insert(aiCalls)
      .values(Array.from({ length: COACH_LIMITS.appCallsPerDay }, () => ({ userId: 99, kind: 'chat' as const })))
      .run()
    expect(await (await post('/chat', { message: 'ciao' })).json()).toEqual({ error: 'coach_app_limit' })
  })
})
