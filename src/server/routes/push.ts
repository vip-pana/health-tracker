import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { db } from '../db/client'
import { pushSubscriptions } from '../db/schema'
import { cancelRest, scheduleRest, sendPush, vapidKeys } from '../push'
import { uid } from '../auth/user'

const tag = z.string().regex(/^[\w-]{1,40}$/)

export const pushRoutes = new Hono()
  .get('/key', (c) => c.json({ publicKey: vapidKeys().publicKey }))
  .post(
    '/subscribe',
    zValidator('json', z.object({ endpoint: z.string().url(), keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }) })),
    (c) => {
      const { endpoint, keys } = c.req.valid('json')
      // The page's own origin (browsers send it on POST): the https Tailscale address.
      vapidKeys(c.req.header('origin'))
      // An endpoint is one browser: if another account registered it before, it now belongs to whoever subscribes.
      db.insert(pushSubscriptions)
        .values({ userId: uid(), endpoint, p256dh: keys.p256dh, auth: keys.auth })
        .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId: uid(), p256dh: keys.p256dh, auth: keys.auth } })
        .run()
      return c.json({ ok: true }, 201)
    },
  )
  // A notification right now, to check that it arrives.
  .post('/test', async (c) => c.json({ sent: await sendPush({ title: 'Notifiche attive', body: 'Ti avviso qui quando finisce il recupero.' }) }))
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
  .delete('/timer/:tag', zValidator('param', z.object({ tag })), (c) => c.json({ cancelled: cancelRest(c.req.valid('param').tag) }))
