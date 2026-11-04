import { Hono, type Context } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import {
  MIN_PASSWORD,
  createInvite,
  endSession,
  getUser,
  inviteValid,
  listInvites,
  login,
  needsSetup,
  normalizeEmail,
  setupOwner,
  signUp,
} from '../auth/accounts'
import { uid } from '../auth/user'

// Phones' autocomplete may add spaces around the email: trimmed before it is checked.
const credentials = z.object({ email: z.string().trim().pipe(z.email().max(200)), password: z.string().min(MIN_PASSWORD).max(200) })

/*
  Wrong guesses, counted in memory for 15 minutes (a restart only resets them). Two counters, so neither
  a slow guess at one account from many places nor a fast guess at many accounts from one place gets far:
  - per email: 10 wrong passwords;
  - per address: 30 wrong passwords or invite codes. Behind the Cloudflare tunnel every request reaches
    the app from localhost: the visitor's address is in CF-Connecting-IP (set by Cloudflare).
*/
const WINDOW = 15 * 60_000
const LIMITS = { email: 10, ip: 30 }
const misses = new Map<string, number[]>()
const recent = (key: string) => (misses.get(key) ?? []).filter((t) => Date.now() - t < WINDOW)
const miss = (...keys: string[]) => keys.forEach((k) => misses.set(k, [...recent(k), Date.now()]))
const clientIp = (c: Context) => `ip:${c.req.header('cf-connecting-ip') ?? 'direct'}`
const blocked = (c: Context, email?: string) => recent(clientIp(c)).length >= LIMITS.ip || (!!email && recent(email).length >= LIMITS.email)

const bearer = (header: string | undefined) => header?.match(/^Bearer (.+)$/)?.[1] ?? null

// Open routes: they work without a session (the middleware in app.ts lets /auth/* through, except /me,
// /logout and /invites, which need one).
export const publicAuthRoutes = new Hono()
  .get('/status', (c) => c.json({ needsSetup: needsSetup() }))
  .post('/setup', zValidator('json', credentials), async (c) => {
    const { email, password } = c.req.valid('json')
    const token = await setupOwner(email, password)
    return token ? c.json({ token }, 201) : c.json({ error: 'already_set_up' }, 409)
  })
  .post('/login', zValidator('json', z.object({ email: z.string().max(200), password: z.string().max(200) })), async (c) => {
    const { email, password } = c.req.valid('json')
    const key = normalizeEmail(email)
    if (blocked(c, key)) return c.json({ error: 'too_many_attempts' }, 429)
    const token = await login(email, password)
    if (!token) {
      miss(key, clientIp(c))
      return c.json({ error: 'wrong_credentials' }, 401)
    }
    misses.delete(key)
    return c.json({ token }, 200)
  })
  .get('/invite/:code', (c) => {
    if (blocked(c)) return c.json({ error: 'too_many_attempts' }, 429)
    const valid = inviteValid(c.req.param('code'))
    if (!valid) miss(clientIp(c))
    return c.json({ valid })
  })
  .post('/signup', zValidator('json', credentials.extend({ code: z.string().min(1).max(100) })), async (c) => {
    const { code, email, password } = c.req.valid('json')
    if (blocked(c)) return c.json({ error: 'too_many_attempts' }, 429)
    const r = await signUp(code, email, password)
    if (r === 'invalid') {
      miss(clientIp(c))
      return c.json({ error: 'invite_invalid' }, 400)
    }
    if (r === 'taken') return c.json({ error: 'email_taken' }, 409)
    return c.json(r, 201)
  })

// Routes for a signed-in user.
export const authRoutes = new Hono()
  .get('/me', (c) => c.json(getUser(uid())!))
  .post('/logout', (c) => {
    const token = bearer(c.req.header('authorization'))
    if (token) endSession(token)
    return c.json({ ok: true })
  })
  .get('/invites', (c) => {
    if (!getUser(uid())?.isAdmin) return c.json({ error: 'forbidden' }, 403)
    return c.json(listInvites(uid()))
  })
  .post('/invites', (c) => {
    if (!getUser(uid())?.isAdmin) return c.json({ error: 'forbidden' }, 403)
    return c.json(createInvite(uid()), 201)
  })
