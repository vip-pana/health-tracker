import { afterEach, describe, expect, test } from 'bun:test'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { pushSubscriptions, workoutSessions } from '@/server/db/schema'
import { pendingRests, sendPush, vapidKeys } from '@/server/push'
import { recentSessionNotes } from '@/server/coach/context'

const post = (path: string, body: unknown, origin = 'https://phone.example.ts.net') =>
  app.request(`/api${path}`, { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify(body) })

afterEach(() => {
  db.delete(pushSubscriptions).run()
  db.delete(workoutSessions).run()
})

describe('rest timer push', () => {
  test('subscribe stores the device and takes the https origin as VAPID subject', async () => {
    const key = (await (await app.request('/api/push/key')).json()) as { publicKey: string }
    expect(key.publicKey.length).toBeGreaterThan(40)
    expect((await post('/push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } })).status).toBe(201)
    expect(db.select().from(pushSubscriptions).all()).toHaveLength(1)
    expect(vapidKeys().subject).toBe('https://phone.example.ts.net')
  })

  test('a timer is scheduled and cancelled by tag; past or far times are refused', async () => {
    const ok = (await (await post('/push/timer', { tag: 'rest', at: Date.now() + 60_000, title: 'Recupero finito', body: 'Tocca a te' })).json()) as {
      scheduled: boolean
    }
    expect(ok.scheduled).toBe(true)
    expect(pendingRests()).toEqual(['rest'])
    const cancelled = (await (await app.request('/api/push/timer/rest', { method: 'DELETE' })).json()) as { cancelled: boolean }
    expect(cancelled.cancelled).toBe(true)
    expect(pendingRests()).toEqual([])
    const past = (await (await post('/push/timer', { tag: 'rest', at: Date.now() - 1000, title: 't', body: 'b' })).json()) as { scheduled: boolean }
    expect(past.scheduled).toBe(false)
  })

  test('send reaches every device and forgets the gone ones', async () => {
    await post('/push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/live', keys: { p256dh: 'p', auth: 'a' } })
    await post('/push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/gone', keys: { p256dh: 'p', auth: 'a' } })
    const sent = await sendPush({ title: 't', body: 'b' }, (async (sub: { endpoint: string }) => {
      if (sub.endpoint.endsWith('gone')) throw Object.assign(new Error('gone'), { statusCode: 410 })
      return { statusCode: 201, body: '', headers: {} }
    }) as never)
    expect(sent).toBe(1)
    expect(
      db
        .select()
        .from(pushSubscriptions)
        .all()
        .map((s) => s.endpoint),
    ).toEqual(['https://fcm.googleapis.com/fcm/send/live'])
  })
})

describe('workout notes for the coach', () => {
  test('only sessions with a note, newest first', () => {
    db.insert(workoutSessions).values({ date: '2026-10-30', label: 'A', notes: 'Pike push-up saltato: non capisco la posizione' }).run()
    db.insert(workoutSessions).values({ date: '2026-10-31', label: 'B', notes: null }).run()
    db.insert(workoutSessions).values({ date: '2026-11-01', label: 'C', notes: 'Spalla ok' }).run()
    expect(recentSessionNotes().map((n) => n.session)).toEqual(['C', 'A'])
  })

  test('only real push services are accepted as endpoints, never internal addresses', async () => {
    for (const endpoint of ['https://192.168.1.1/x', 'https://victus.tail134f9a.ts.net/x', 'http://fcm.googleapis.com/fcm/send/x', 'https://evil.example/x'])
      expect((await post('/push/subscribe', { endpoint, keys: { p256dh: 'p', auth: 'a' } })).status).toBe(400)
    for (const endpoint of ['https://web.push.apple.com/abc', 'https://updates.push.services.mozilla.com/wpush/v2/abc'])
      expect((await post('/push/subscribe', { endpoint, keys: { p256dh: 'p', auth: 'a' } })).status).toBe(201)
  })
})
