import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { and, eq } from 'drizzle-orm'
import webpush from 'web-push'
import { db, dbPath } from './db/client'
import { pushSubscriptions } from './db/schema'
import { uid } from './auth/user'

/*
  Web Push for the rest timer (and the daily reminders, reminders.ts): when the phone leaves the app during a rest, the app asks the server
  to notify it at the end (a timer here, in memory), and cancels when it comes back. On iPhone this
  works only for the PWA added to the Home screen (iOS 16.4+), after the user allowed notifications.
  VAPID keys are made once and kept next to the database (vapid.json); tests keep them in memory.
*/

type Vapid = { publicKey: string; privateKey: string; subject: string }
let vapid: Vapid | null = null

// Apple rejects a VAPID subject without a real address: the app's own https origin is used, taken
// from the first subscription (PUSH_SUBJECT overrides it).
export function vapidKeys(origin?: string): Vapid {
  if (vapid && (vapid.subject || !origin)) return vapid
  const file = dbPath === ':memory:' ? null : `${dirname(dbPath)}/vapid.json`
  if (vapid) {
    // Keys known, subject still missing: fall through to set it.
  } else if (file && existsSync(file)) vapid = JSON.parse(readFileSync(file, 'utf8')) as Vapid
  else {
    vapid = { ...webpush.generateVAPIDKeys(), subject: '' }
    if (file) writeFileSync(file, JSON.stringify(vapid), { mode: 0o600 })
  }
  const subject = process.env.PUSH_SUBJECT || vapid.subject || (origin?.startsWith('https://') ? origin : '')
  if (subject !== vapid.subject && file) writeFileSync(file, JSON.stringify({ ...vapid, subject }), { mode: 0o600 })
  vapid = { ...vapid, subject }
  return vapid
}

export type PushMessage = { title: string; body: string; url?: string; tag?: string }

// Send to every device of the signed-in user (a timer keeps the user who set it); forget the ones the push service says are gone.
// ttl: seconds the push service keeps it for a phone that is offline (a rest is over in two minutes, a reminder lasts longer).
export async function sendPush(message: PushMessage, send: typeof webpush.sendNotification = webpush.sendNotification, ttl = 120) {
  const keys = vapidKeys()
  if (!keys.subject) return 0
  const subs = db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, uid())).all()
  let sent = 0
  for (const s of subs) {
    try {
      await send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message), {
        vapidDetails: { subject: keys.subject, publicKey: keys.publicKey, privateKey: keys.privateKey },
        TTL: ttl,
        urgency: ttl > 120 ? 'normal' : 'high',
      })
      sent++
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode
      if (status === 404 || status === 410)
        db.delete(pushSubscriptions)
          .where(and(eq(pushSubscriptions.userId, uid()), eq(pushSubscriptions.id, s.id)))
          .run()
      else console.error('push failed', status ?? e)
    }
  }
  return sent
}

// Pending timer notifications by user and tag (one per timer, e.g. "rest"): a user only replaces or
// cancels their own. Lost on restart: fine for rests.
const timers = new Map<string, ReturnType<typeof setTimeout>>()
const MAX_DELAY = 2 * 60 * 60 * 1000
const keyOf = (tag: string) => `${uid()}:${tag}`

export function scheduleRest(tag: string, at: number, message: PushMessage) {
  cancelRest(tag)
  const delay = at - Date.now()
  if (delay <= 0 || delay > MAX_DELAY) return false
  // A handful of pending timers per user is plenty (one rest at a time in practice).
  if (pendingRests().length >= 10) return false
  const key = keyOf(tag)
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key)
      void sendPush({ ...message, tag })
    }, delay),
  )
  return true
}

export function cancelRest(tag: string) {
  const key = keyOf(tag)
  const t = timers.get(key)
  if (t) clearTimeout(t)
  return timers.delete(key)
}

// The signed-in user's pending tags.
export const pendingRests = () => {
  const prefix = keyOf('')
  return [...timers.keys()].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length))
}
