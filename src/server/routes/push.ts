import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { db } from '../db/client'
import { pushSubscriptions, reminderSettings } from '../db/schema'
import { count, desc, eq, inArray } from 'drizzle-orm'
import { cancelRest, scheduleRest, sendPush, vapidKeys, type PushMessage } from '../push'
import { uid } from '../auth/user'
import { locale } from '../i18n'
import { passedToday, upcomingReminders } from '../reminders'
import { serverToday } from '../profile'
import { REMINDER_KINDS, TIME, withDefaults, type ReminderKind } from '../../shared/reminders'
import type { Locale } from '../../shared/i18n'

const tag = z.string().regex(/^[\w-]{1,40}$/)

/*
  Only the real push services: the server sends a request to whatever endpoint is registered, so any
  other address (the home network, the tailnet) would let a user make it call internal hosts.
  Apple (Safari/iOS), Google (Chrome, Android), Mozilla (Firefox), Microsoft (Edge).
*/
const PUSH_HOSTS = [
  /(^|\.)push\.apple\.com$/,
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /(^|\.)notify\.windows\.com$/,
]
const pushEndpoint = z
  .string()
  .url()
  .max(1000)
  .refine((u) => {
    const url = new URL(u)
    return url.protocol === 'https:' && PUSH_HOSTS.some((h) => h.test(url.hostname))
  }, 'not a push service')
const MAX_DEVICES = 10

const reminder = z.object({ on: z.boolean(), time: z.string().regex(TIME) })
const reminderConfig = z.object(Object.fromEntries(REMINDER_KINDS.map((k) => [k, reminder])) as Record<ReminderKind, typeof reminder>)

const reminderRow = () => db.select().from(reminderSettings).where(eq(reminderSettings.userId, uid())).get()

// The user's reminders, plus how many devices can receive them.
function remindersView() {
  const devices = db.select({ n: count() }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, uid())).get()?.n ?? 0
  return { config: withDefaults(reminderRow()?.config), devices }
}

const TEST_PUSH: Record<Locale, PushMessage> = {
  it: { title: 'Notifiche attive', body: 'Ti avviso qui quando finisce il recupero.' },
  en: { title: 'Notifications on', body: 'I will let you know here when your rest is over.' },
}

// "Prova" at most every 10 s per user (it sends to every device).
const lastTest = new Map<number, number>()

export const pushRoutes = new Hono()
  .get('/key', (c) => c.json({ publicKey: vapidKeys().publicKey }))
  .post(
    '/subscribe',
    zValidator('json', z.object({ endpoint: pushEndpoint, keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(200) }) })),
    (c) => {
      const { endpoint, keys } = c.req.valid('json')
      // The page's own origin (browsers send it on POST): the site's https address.
      vapidKeys(c.req.header('origin'))
      // An endpoint is one browser: if another account registered it before, it now belongs to whoever subscribes.
      db.insert(pushSubscriptions)
        .values({ userId: uid(), endpoint, p256dh: keys.p256dh, auth: keys.auth })
        .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId: uid(), p256dh: keys.p256dh, auth: keys.auth } })
        .run()
      // At most MAX_DEVICES per user: the oldest go.
      const extra = db
        .select({ id: pushSubscriptions.id })
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.userId, uid()))
        .orderBy(desc(pushSubscriptions.id))
        .all()
        .slice(MAX_DEVICES)
      if (extra.length)
        db.delete(pushSubscriptions)
          .where(
            inArray(
              pushSubscriptions.id,
              extra.map((e) => e.id),
            ),
          )
          .run()
      return c.json({ ok: true }, 201)
    },
  )
  // A notification right now, to check that it arrives.
  .post('/test', async (c) => {
    if (Date.now() - (lastTest.get(uid()) ?? 0) < 10_000) return c.json({ error: 'too_many_attempts' }, 429)
    lastTest.set(uid(), Date.now())
    return c.json({ sent: await sendPush(TEST_PUSH[locale()]) })
  })
  // Notify at `at` (epoch ms) unless cancelled first: the rest timer while the app is in background.
  .post(
    '/timer',
    zValidator(
      'json',
      z.object({ tag, at: z.number().int().positive(), title: z.string().max(80), body: z.string().max(200), url: z.string().max(200).optional() }),
    ),
    (c) => {
      const { tag: t, at, ...message } = c.req.valid('json')
      return c.json({ scheduled: scheduleRest(t, at, message) })
    },
  )
  // Daily reminders (reminders.ts). Reading them also refreshes the language their texts use.
  .get('/reminders', (c) => {
    const row = reminderRow()
    if (row && row.locale !== locale()) db.update(reminderSettings).set({ locale: locale() }).where(eq(reminderSettings.userId, uid())).run()
    return c.json(remindersView())
  })
  // The iOS app's own schedule (local notifications): the reminders still to do in the next week.
  .get('/reminders/upcoming', (c) => c.json(upcomingReminders(7)))
  .put('/reminders', zValidator('json', reminderConfig), (c) => {
    const config = c.req.valid('json')
    // Times already past today count as checked, so saving never fires a reminder on the spot.
    const today = serverToday()
    const sent = Object.fromEntries(passedToday(config).map((k) => [k, today]))
    db.insert(reminderSettings)
      .values({ userId: uid(), config, locale: locale(), sent })
      .onConflictDoUpdate({ target: reminderSettings.userId, set: { config, locale: locale(), sent, updatedAt: new Date() } })
      .run()
    return c.json(remindersView())
  })
  .delete('/timer/:tag', zValidator('param', z.object({ tag })), (c) => c.json({ cancelled: cancelRest(c.req.valid('param').tag) }))
