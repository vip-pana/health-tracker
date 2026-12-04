import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { eq } from 'drizzle-orm'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import {
  aiProposals,
  bodyWeights,
  coachChats,
  coachMessages,
  diaryDays,
  diaryEntries,
  exercises,
  plans,
  products,
  pushSubscriptions,
  sessions,
  shoppingItems,
  trainingPrograms,
  userProfile,
  users,
  workoutSessions,
} from '@/server/db/schema'
import { pendingRests } from '@/server/push'

// Two accounts on one database: whatever user 1 owns must look missing to user 2.
process.env.REGOLO_API_KEY = 'test'

const TOKEN2 = 'test-second-user-token'
let user2: number

// As user 1 (tests/setup.ts signs every request in) or, with `as2`, as user 2.
const req = (method: string, path: string, body?: unknown, as2 = false) =>
  app.request(`/api${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json', origin: 'https://phone.example.ts.net' } : {}),
      ...(as2 ? { authorization: `Bearer ${TOKEN2}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
const as2 = (method: string, path: string, body?: unknown) => req(method, path, body, true)
const json = async <T>(r: Response | Promise<Response>) => (await (await r).json()) as T

beforeAll(() => {
  user2 = db.insert(users).values({ email: 'second@test.local', passwordHash: 'x' }).returning().get().id
  db.insert(sessions)
    .values({ userId: user2, tokenHash: new Bun.CryptoHasher('sha256').update(TOKEN2).digest('hex'), expiresAt: new Date(Date.now() + 864e5) })
    .run()
})

afterEach(() => {
  for (const t of [
    aiProposals,
    coachMessages,
    coachChats,
    diaryEntries,
    diaryDays,
    workoutSessions,
    trainingPrograms,
    plans,
    products,
    userProfile,
    bodyWeights,
    pushSubscriptions,
    shoppingItems,
  ])
    db.delete(t).run()
})

afterAll(() => {
  db.delete(sessions).where(eq(sessions.userId, user2)).run()
  db.delete(users).where(eq(users.id, user2)).run()
})

describe('per-user isolation', () => {
  test("plans: another user's plan and options behave as missing", async () => {
    const pasta = db.insert(products).values({ userId: 1, name: 'Pasta', kcal: 350, protein: 12, carbs: 70, fat: 2 }).returning().get().id
    const plan = await json<{ id: number }>(req('POST', '/plans', { name: 'Mio' }))
    const option = await json<{ id: number }>(
      req('POST', `/plans/${plan.id}/options`, { mealSlot: 'pranzo', name: 'A', items: [{ productId: pasta, quantity: 80 }] }),
    )

    expect(await json(as2('GET', '/plans'))).toEqual([])
    expect(await json(as2('GET', '/plans/active'))).toBeNull()
    expect((await as2('GET', `/plans/${plan.id}`)).status).toBe(404)
    expect((await as2('GET', `/plans/${plan.id}/shopping`)).status).toBe(404)
    expect((await as2('PUT', `/plans/${plan.id}`, { name: 'Rubato' })).status).toBe(404)
    expect((await as2('POST', `/plans/${plan.id}/activate`)).status).toBe(404)
    expect((await as2('POST', `/plans/${plan.id}/options`, { mealSlot: 'cena', name: 'X' })).status).toBe(404)
    expect((await as2('PUT', `/plans/${plan.id}/schedule`, { weekday: 1, mealSlot: 'pranzo', mealOptionId: option.id })).status).toBe(404)
    expect((await as2('PUT', `/plans/options/${option.id}`, { name: 'X', items: [] })).status).toBe(404)
    expect((await as2('POST', `/plans/options/${option.id}/duplicate`)).status).toBe(404)
    expect((await as2('DELETE', `/plans/options/${option.id}`)).status).toBe(404)
    expect((await as2('DELETE', `/plans/${plan.id}`)).status).toBe(404)
    // User 2's own plan cannot use user 1's product either.
    const own = await json<{ id: number }>(as2('POST', '/plans', { name: 'Suo' }))
    expect((await as2('POST', `/plans/${own.id}/options`, { mealSlot: 'cena', name: 'X', items: [{ productId: pasta, quantity: 10 }] })).status).toBe(400)

    const full = await json<{ plan: { name: string }; slots: { options: { name: string; items: unknown[] }[] }[] }>(req('GET', `/plans/${plan.id}`))
    expect(full.plan.name).toBe('Mio')
    expect(full.slots.flatMap((s) => s.options)).toMatchObject([{ name: 'A', items: [{}] }])
    expect((await json<{ name: string }[]>(req('GET', '/plans'))).map((p) => p.name)).toEqual(['Mio'])
  })

  test("training: another user's program, session and sets behave as missing", async () => {
    const squat = db.select().from(exercises).where(eq(exercises.userId, 1)).get()!.id
    const program = await json<{ id: number }>(
      req('POST', '/training/programs', { name: 'P', days: [{ name: 'A', exercises: [{ exerciseId: squat, sets: 3 }] }] }),
    )
    const full = await json<{ days: { id: number }[] }>(req('GET', `/training/programs/${program.id}`))
    const dayId = full.days[0]!.id
    const session = await json<{ id: number }>(req('POST', '/training/sessions', { date: '2026-10-27', programDayId: dayId }))
    const set = await json<{ id: number }>(req('POST', `/training/sessions/${session.id}/sets`, { exerciseId: squat, reps: 8, loadKg: 60 }))

    expect(await json(as2('GET', '/training/programs'))).toEqual([])
    expect((await as2('GET', `/training/programs/${program.id}`)).status).toBe(404)
    expect((await as2('PUT', `/training/programs/${program.id}`, { name: 'X', days: [{ name: 'A', exercises: [] }] })).status).toBe(404)
    expect((await as2('POST', `/training/programs/${program.id}/activate`)).status).toBe(404)
    expect((await as2('POST', '/training/sessions', { date: '2026-10-27', programDayId: dayId })).status).toBe(404)
    expect((await as2('GET', `/training/sessions/${session.id}`)).status).toBe(404)
    expect((await as2('PUT', `/training/sessions/${session.id}/swap`, { plannedExerciseId: squat, exerciseId: null })).status).toBe(404)
    expect((await as2('PUT', `/training/sessions/${session.id}/routine`, { part: 'warmup', done: true })).status).toBe(404)
    expect((await as2('PUT', `/training/sessions/${session.id}/skip`, { plannedExerciseId: squat, skipped: true })).status).toBe(404)
    expect((await as2('POST', `/training/sessions/${session.id}/sets`, { exerciseId: squat, reps: 1 })).status).toBe(404)
    expect((await as2('POST', `/training/sessions/${session.id}/finish`, { durationMin: 10 })).status).toBe(404)
    expect((await as2('DELETE', `/training/sets/${set.id}`)).status).toBe(404)
    expect((await as2('DELETE', `/training/sessions/${session.id}`)).status).toBe(404)
    expect((await as2('DELETE', `/training/programs/${program.id}`)).status).toBe(404)
    const today = await json<{ program: unknown; sessions: unknown[]; recent: unknown[] }>(as2('GET', '/training/today/2026-10-27'))
    expect(today).toMatchObject({ program: null, sessions: [], recent: [] })

    const view = await json<{ session: { warmupDone: boolean; finishedAt: unknown }; items: { sets: unknown[] }[] }>(
      req('GET', `/training/sessions/${session.id}`),
    )
    expect(view.session).toMatchObject({ warmupDone: false, finishedAt: null })
    expect(view.items.flatMap((i) => i.sets)).toHaveLength(1)
    expect((await json<{ program: { name: string } }>(req('GET', `/training/programs/${program.id}`))).program.name).toBe('P')
  })

  test("diary: another user's entries behave as missing", async () => {
    const [entry] = await json<{ id: number }[]>(
      req('POST', '/diary/day/2026-10-27/entries', { mealSlot: 'pranzo', items: [{ kind: 'quick', label: 'Pizza', kcal: 800 }] }),
    )
    const day = await json<{ entries: unknown[] }>(as2('GET', '/diary/day/2026-10-27'))
    expect(day.entries).toEqual([])
    expect(await json(as2('GET', '/diary/history?from=2026-10-01&to=2026-10-31'))).toEqual([])
    expect((await as2('PUT', `/diary/entries/${entry!.id}`, { label: 'X', kcal: 1 })).status).toBe(404)
    expect((await as2('DELETE', `/diary/entries/${entry!.id}`)).status).toBe(404)
    expect((await json<{ entries: { label: string; kcal: number }[] }>(req('GET', '/diary/day/2026-10-27'))).entries).toMatchObject([
      { label: 'Pizza', kcal: 800 },
    ])
  })

  test("coach: another user's proposals and chat messages behave as missing", async () => {
    // User 2 needs targets, or "accept" stops at profile_incomplete before looking at the message.
    db.insert(userProfile).values({ userId: user2, birthDate: '1990-01-01', sex: 'f', heightCm: 165, activityLevel: 'moderato', goal: 'mantenere' }).run()
    db.insert(bodyWeights).values({ userId: user2, date: '2026-10-30', weightKg: 60 }).run()
    const draft = db.insert(aiProposals).values({ userId: 1, kind: 'scheda', model: 'm', status: 'bozza', draft: {} }).returning().get()
    const failed = db.insert(aiProposals).values({ userId: 1, kind: 'scheda', model: 'm', status: 'errore', error: 'giù' }).returning().get()
    const imported = db
      .insert(aiProposals)
      .values({ userId: 1, kind: 'scheda', origin: 'importazione', model: 'm', status: 'bozza', draft: {}, reply: '{}', sent: [] })
      .returning()
      .get()
    const chat = db.insert(coachChats).values({ userId: 1 }).returning().get()
    const suggestion = db
      .insert(coachMessages)
      .values({ userId: 1, chatId: chat.id, role: 'assistant', kind: 'suggestion', data: { kind: 'scheda', request: 'più corsa' }, content: 'Proposta' })
      .returning()
      .get()

    expect(await json(as2('GET', '/coach/proposals'))).toEqual([])
    expect(await json(as2('GET', '/coach/chat'))).toEqual([])
    expect(await json(as2('GET', '/coach/chats'))).toEqual([])
    expect((await as2('GET', `/coach/chat?chat=${chat.id}`)).status).toBe(404)
    expect((await as2('POST', '/coach/chat', { message: 'ciao', chatId: chat.id })).status).toBe(404)
    expect((await as2('POST', '/coach/chat/action', { action: 'scheda', chatId: chat.id })).status).toBe(404)
    expect((await as2('GET', `/coach/proposals/${draft.id}`)).status).toBe(404)
    expect((await as2('POST', `/coach/proposals/${draft.id}/approve`)).status).toBe(404)
    expect((await as2('POST', `/coach/proposals/${draft.id}/discard`)).status).toBe(404)
    expect((await as2('POST', `/coach/proposals/${failed.id}/retry`)).status).toBe(404)
    expect((await as2('POST', `/coach/proposals/${imported.id}/correct`, { message: 'Il giorno A è il lunedì' })).status).toBe(404)
    expect((await as2('POST', `/coach/chat/${suggestion.id}/accept`)).status).toBe(404)
    expect((await as2('DELETE', `/coach/chats/${chat.id}`)).status).toBe(404)
    expect((await as2('PATCH', `/coach/chats/${chat.id}`, { title: 'mia' })).status).toBe(404)

    // Untouched for their owner.
    expect(db.select().from(aiProposals).where(eq(aiProposals.id, draft.id)).get()!.status).toBe('bozza')
    expect(db.select().from(aiProposals).where(eq(aiProposals.id, failed.id)).get()!.status).toBe('errore')
    expect(db.select().from(aiProposals).where(eq(aiProposals.id, imported.id)).get()!.status).toBe('bozza')
    expect(db.select().from(coachMessages).where(eq(coachMessages.id, suggestion.id)).get()!.kind).toBe('suggestion')
    expect(await json<{ id: number }[]>(req('GET', '/coach/chats'))).toEqual([expect.objectContaining({ id: chat.id })])
    expect(await json<unknown[]>(req('GET', '/coach/proposals'))).toHaveLength(3)
    expect(db.select().from(aiProposals).all()).toHaveLength(3)
  })

  test("shopping: items added by hand are per user; clearing removes only one's own ticked ones", async () => {
    const milk = await json<{ id: number; done: boolean }>(req('POST', '/shopping', { name: '  Detersivo  ' }))
    expect(milk).toMatchObject({ name: 'Detersivo', done: false })
    const coffee = await json<{ id: number }>(as2('POST', '/shopping', { name: 'Caffè' }))
    expect((await req('POST', '/shopping', { name: '   ' })).status).toBe(400)

    expect(await json(as2('GET', '/shopping'))).toMatchObject([{ name: 'Caffè' }])
    expect((await as2('PATCH', `/shopping/${milk.id}`, { done: true })).status).toBe(404)
    expect(await json(req('PATCH', `/shopping/${milk.id}`, { done: true }))).toMatchObject({ done: true })
    expect((await as2('PATCH', `/shopping/${coffee.id}`, { done: true })).status).toBe(200)

    await as2('DELETE', `/shopping/${milk.id}`)
    await req('DELETE', '/shopping/done')
    expect(await json(req('GET', '/shopping'))).toEqual([])
    expect(await json(as2('GET', '/shopping'))).toMatchObject([{ name: 'Caffè', done: true }])
  })

  test('push: timers and devices are per user; a device subscribing again moves to the new account', async () => {
    const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/shared', keys: { p256dh: 'p', auth: 'a' } }
    expect((await req('POST', '/push/subscribe', sub)).status).toBe(201)
    expect((await as2('POST', '/push/subscribe', sub)).status).toBe(201)
    expect(db.select().from(pushSubscriptions).all()).toMatchObject([{ userId: user2, endpoint: sub.endpoint }])

    expect(await json(req('POST', '/push/timer', { tag: 'rest', at: Date.now() + 60_000, title: 't', body: 'b' }))).toEqual({ scheduled: true })
    expect(await json(as2('DELETE', '/push/timer/rest'))).toEqual({ cancelled: false })
    expect(pendingRests()).toEqual(['rest'])
    expect(await json(req('DELETE', '/push/timer/rest'))).toEqual({ cancelled: true })
    expect(pendingRests()).toEqual([])
  })
})
