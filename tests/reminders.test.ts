import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { bodyWeights, diaryEntries, programDays, pushSubscriptions, reminderSettings, trainingPrograms, users, workoutSessions } from '@/server/db/schema'
import { runReminders } from '@/server/reminders'
import { DEFAULT_REMINDERS, type ReminderConfig } from '@/shared/reminders'

// Monday 2026-11-09, local time (the server's day).
const at = (hh: number, mm = 0, day = 9) => new Date(2026, 10, day, hh, mm)

const sent: { endpoint: string; body: { title: string; body: string; url: string; tag: string } }[] = []
const send = (async (sub: { endpoint: string }, payload: string) => {
  sent.push({ endpoint: sub.endpoint, body: JSON.parse(payload) })
  return { statusCode: 201, body: '', headers: {} }
}) as never

const config = (patch: Partial<ReminderConfig>): ReminderConfig => ({ ...DEFAULT_REMINDERS, ...patch })
const save = (userId: number, patch: Partial<ReminderConfig>, locale: 'it' | 'en' = 'it') =>
  db
    .insert(reminderSettings)
    .values({ userId, config: config(patch), locale })
    .run()

beforeAll(async () => {
  // A device (and the VAPID subject, taken from the https origin of the first subscription).
  await app.request('/api/push/subscribe', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://phone.example.ts.net' },
    body: JSON.stringify({ endpoint: 'https://fcm.googleapis.com/fcm/send/owner', keys: { p256dh: 'p', auth: 'a' } }),
  })
})

afterEach(() => {
  sent.length = 0
  for (const t of [reminderSettings, bodyWeights, diaryEntries, workoutSessions, programDays, trainingPrograms]) db.delete(t).run()
})

describe('daily reminders', () => {
  test('weigh-in: once, at its time, only without a weigh-in that day', async () => {
    save(1, { weigh: { on: true, time: '08:00' } })
    expect(await runReminders(at(7, 59), send)).toEqual({})
    expect(await runReminders(at(8, 0), send)).toEqual({ 1: ['weigh'] })
    expect(sent[0]!.body).toMatchObject({ title: 'Pesata', url: '/progressi', tag: 'reminder-weigh' })
    expect(await runReminders(at(8, 1), send)).toEqual({})

    db.insert(bodyWeights).values({ userId: 1, date: '2026-11-10', weightKg: 80 }).run()
    expect(await runReminders(at(8, 0, 10), send)).toEqual({})
  })

  test('a server down at the time still sends within two hours, not later', async () => {
    save(1, { weigh: { on: true, time: '08:00' } })
    expect(await runReminders(at(10, 1), send)).toEqual({})
    expect(await runReminders(at(9, 59, 10), send)).toEqual({ 1: ['weigh'] })
  })

  test('meals without a plan: only when the diary is empty; texts in the saved language', async () => {
    save(1, { meals: { on: true, time: '21:30' } }, 'en')
    expect(await runReminders(at(21, 30), send)).toEqual({ 1: ['meals'] })
    expect(sent[0]!.body.body).toBe('Nothing logged in the diary today yet.')

    db.insert(diaryEntries).values({ userId: 1, date: '2026-11-10', mealSlot: 'pranzo', kind: 'quick', label: 'Pasta', kcal: 600 }).run()
    expect(await runReminders(at(21, 30, 10), send)).toEqual({})
  })

  test('workout: on the weekday of a program day, unless a session was started', async () => {
    const program = db.insert(trainingPrograms).values({ userId: 1, name: 'Forza', isActive: true }).returning().get()
    db.insert(programDays).values({ userId: 1, programId: program.id, name: 'Giorno A', weekday: 1 }).run()
    save(1, { workout: { on: true, time: '18:00' } })
    expect(await runReminders(at(18, 0), send)).toEqual({ 1: ['workout'] })
    expect(sent[0]!.body.body).toBe('Oggi tocca a Giorno A.')
    // Tuesday: no day planned.
    expect(await runReminders(at(18, 0, 10), send)).toEqual({})
    // Next Monday, only a preview opened: still to do.
    db.insert(workoutSessions).values({ userId: 1, date: '2026-11-16', label: 'Giorno A' }).run()
    expect(await runReminders(at(18, 0, 16), send)).toEqual({ 1: ['workout'] })
    // Already trained.
    db.insert(workoutSessions).values({ userId: 1, date: '2026-11-16', label: 'Corsa', startedAt: new Date() }).run()
    expect(await runReminders(at(18, 0, 16), send)).toEqual({})
  })

  test('each user gets only their own reminders, on their own devices', async () => {
    db.insert(users).values({ id: 2, email: 'friend@test.local', passwordHash: '!' }).onConflictDoNothing().run()
    save(2, { weigh: { on: true, time: '08:00' } })
    db.insert(bodyWeights).values({ userId: 1, date: '2026-11-09', weightKg: 80 }).run()
    // User 2 has no device: nothing reaches user 1's.
    expect(await runReminders(at(8, 0), send)).toEqual({})
    expect(sent).toEqual([])
  })
})

describe('reminder settings API', () => {
  test('saved and read back; a time already past today does not fire right away', async () => {
    const empty = (await (await app.request('/api/push/reminders')).json()) as { config: ReminderConfig; devices: number }
    expect(empty).toEqual({ config: DEFAULT_REMINDERS, devices: 1 })

    const body = config({ weigh: { on: true, time: '00:00' } })
    const res = await app.request('/api/push/reminders', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    expect(res.status).toBe(200)
    expect(((await res.json()) as { config: ReminderConfig }).config.weigh).toEqual({ on: true, time: '00:00' })
    const now = new Date()
    expect(await runReminders(now, send)).toEqual({})

    const bad = await app.request('/api/push/reminders', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(config({ weigh: { on: true, time: '25:00' } })),
    })
    expect(bad.status).toBe(400)
  })
})

afterAll(() => db.delete(pushSubscriptions).run())
