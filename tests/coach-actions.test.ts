import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { aiCalls, bodyWeights, coachChats, coachMessages, feedback, sessions, userProfile, users } from '@/server/db/schema'
import { serverToday } from '@/server/profile'
import { sendFeedbackDigest } from '@/server/feedback'
import { addDays } from '@/shared/nutrition'
import { eq } from 'drizzle-orm'
import { outbox, signUpFriend } from './helpers'

process.env.REGOLO_API_KEY = 'test'

const req = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  app.request(`/api${path}`, {
    method,
    headers: { ...headers, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

let replies: string[] = []
let fetchSpy: ReturnType<typeof spyOn>
beforeEach(() => {
  db.insert(userProfile).values({ userId: 1, birthDate: '1990-01-01', sex: 'm', heightCm: 180, injuries: 'Spalla destra' }).run()
  db.insert(bodyWeights).values({ userId: 1, date: '2026-10-30', weightKg: 80 }).run()
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(
    async () => new Response(JSON.stringify({ choices: [{ message: { content: replies.shift() ?? 'Ok.' } }] })),
  )
})
afterEach(() => {
  fetchSpy.mockRestore()
  for (const t of [coachMessages, coachChats, aiCalls, feedback, userProfile, bodyWeights]) db.delete(t).run()
})

type Message = { id: number; kind: string; data: { done?: boolean; [k: string]: unknown }; content: string }
async function tell(message: string, reply: string) {
  replies = [reply]
  await (await req('POST', '/coach/chat', { message })).text()
  const messages = (await (await req('GET', '/coach/chat')).json()) as Message[]
  return messages.findLast((m) => m.kind === 'confirm')!
}

describe('cards the coach offers from the chat', () => {
  test('a note for the profile is added to the field only when confirmed, as the user left it, and once', async () => {
    const card = await tell('non mangio pesce', 'Lo ricordo, se vuoi.\nAZIONE: {"kind": "profilo", "field": "excludedFoods", "text": "pesce"}')
    expect(card.data).toEqual({ kind: 'profilo', field: 'excludedFoods', text: 'pesce', done: false })
    expect(card.content).toContain('Da confermare')
    expect(db.select().from(userProfile).get()!.excludedFoods).toBeNull()
    // The chat list says something waits there.
    expect(((await (await req('GET', '/coach/chats')).json()) as { toConfirm: number }[])[0]!.toConfirm).toBe(1)

    const r = await req('POST', `/coach/chat/${card.id}/confirm`, { kind: 'profilo', field: 'excludedFoods', text: 'pesce e crostacei' })
    expect(r.status).toBe(200)
    expect(((await r.json()) as Message[]).find((m) => m.id === card.id)!.data.done).toBe(true)
    expect(db.select().from(userProfile).get()!.excludedFoods).toBe('pesce e crostacei')
    expect((await req('POST', `/coach/chat/${card.id}/confirm`, { kind: 'profilo', field: 'excludedFoods', text: 'pesce' })).status).toBe(404)

    // A field that already has text gets a new line; the same line twice is not repeated.
    const knee = await tell('mi fa male il ginocchio', 'Ok.\nAZIONE: {"kind": "profilo", "field": "injuries", "text": "Ginocchio sinistro"}')
    await req('POST', `/coach/chat/${knee.id}/confirm`, knee.data)
    expect(db.select().from(userProfile).get()!.injuries).toBe('Spalla destra\nGinocchio sinistro')
  })

  test('a profile field never gets cut: when the note does not fit, the card says so and nothing changes', async () => {
    const long = 'x'.repeat(1995)
    db.update(userProfile).set({ trainingNotes: long }).run()
    const card = await tell('niente salti', 'Ok.\nAZIONE: {"kind": "profilo", "field": "trainingNotes", "text": "Niente salti"}')
    const r = await req('POST', `/coach/chat/${card.id}/confirm`, card.data)
    expect(r.status).toBe(400)
    expect(await r.json()).toEqual({ error: 'profile_field_full' })
    expect(db.select().from(userProfile).get()!.trainingNotes).toBe(long)
  })

  test('an AZIONE the app cannot read leaves no card and says so', async () => {
    replies = ['Te lo preparo.\nAZIONE: {"kind": "peso", "date": "2026-01-01", "kg": 900}']
    await (await req('POST', '/coach/chat', { message: 'peso 900' })).text()
    const messages = (await (await req('GET', '/coach/chat')).json()) as Message[]
    expect(messages.some((m) => m.kind === 'confirm')).toBe(false)
    expect(messages.at(-1)!.content).toContain('Non sono riuscito a prepararlo')
  })

  test('weigh-in and activity: dates within the last week; the kind cannot change on confirm', async () => {
    const today = serverToday()
    const w = await tell('peso 76,44', `Ok.\nAZIONE: {"kind": "peso", "date": "${addDays(today, 2)}", "kg": 76.44}`)
    expect(w.data).toMatchObject({ kind: 'peso', date: today, kg: 76.4 })
    expect((await req('POST', `/coach/chat/${w.id}/confirm`, { kind: 'segnalazione', type: 'idea', text: 'altro' })).status).toBe(404)
    expect((await req('POST', `/coach/chat/${w.id}/confirm`, { kind: 'peso', date: today, kg: 76.2 })).status).toBe(200)

    const a = await tell('ho corso', `Ok.\nAZIONE: {"kind": "attivita", "date": "${addDays(today, -20)}", "activity": "corsa", "minutes": 31.6, "km": 5}`)
    expect(a.data).toMatchObject({ kind: 'attivita', date: addDays(today, -7), activity: 'corsa', minutes: 32, km: 5 })
    expect(a.content).toContain('Corsa, 32 min, 5 km')
  })

  test('a report reaches the team: the admins see it with the sender, other users cannot; a weekly email with the new ones', async () => {
    const card = await tell(
      'il timer non suona',
      'Lo passo al team, se vuoi.\nAZIONE: {"kind": "segnalazione", "type": "problema", "text": "Il timer di recupero non suona su iPhone"}',
    )
    await req('POST', `/coach/chat/${card.id}/confirm`, card.data, {
      'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
    })
    // And one from Impostazioni.
    expect((await req('POST', '/feedback', { type: 'idea', text: 'Grafico del peso per mese', page: '/progressi' })).status).toBe(201)

    const all = (await (await req('GET', '/feedback/all')).json()) as {
      id: number
      type: string
      source: string
      device: string
      email: string
      status: string
    }[]
    expect(all.map((f) => [f.type, f.source, f.status])).toEqual([
      ['idea', 'impostazioni', 'nuova'],
      ['problema', 'chat', 'nuova'],
    ])
    expect(all[1]!.device).toContain('iPhone')
    expect((await req('PATCH', `/feedback/${all[1]!.id}`, { status: 'in_lavorazione' })).status).toBe(200)

    const friend = await signUpFriend('segnalazioni@example.com')
    expect((await req('GET', '/feedback/all', undefined, { authorization: `Bearer ${friend.token}` })).status).toBe(403)
    expect((await req('PATCH', `/feedback/${all[1]!.id}`, { status: 'fatta' }, { authorization: `Bearer ${friend.token}` })).status).toBe(403)

    // Every test email lands in the outbox (tests/setup.ts): the digest goes to the admin, the owner.
    const before = outbox.length
    expect(await sendFeedbackDigest()).toBe(2)
    const sent = outbox.slice(before)
    expect(sent.map((e) => e.to)).toEqual(['owner@test.local'])
    expect(sent[0]!.subject).toContain('2')
    expect(sent[0]!.text).toContain('Il timer di recupero non suona su iPhone')
    // Only new ones next time.
    expect(await sendFeedbackDigest()).toBe(0)
    db.delete(sessions).where(eq(sessions.userId, friend.id)).run()
    db.delete(users).where(eq(users.id, friend.id)).run()
  })
})
