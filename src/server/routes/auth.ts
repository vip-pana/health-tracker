import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import {
  HashBusy,
  MIN_PASSWORD,
  changePassword,
  createInvite,
  endOtherSessions,
  googleLogin,
  googleSignUp,
  linkGoogle,
  unlinkGoogle,
  endSession,
  getUser,
  inviteValid,
  listInvites,
  login,
  needsSetup,
  normalizeEmail,
  passwordMatches,
  setupOwner,
  signUp,
} from '../auth/accounts'
import { uid } from '../auth/user'
import { googleConfig, verifyGoogle } from '../auth/google'
import { deleteAccount, exportData, giveConsent } from '../auth/privacy'
import { attempt, fromTailnet, throttled } from '../auth/throttle'

// Phones' autocomplete may add spaces around the email: trimmed before it is checked.
const credentials = z.object({ email: z.string().trim().pipe(z.email().max(200)), password: z.string().min(MIN_PASSWORD).max(200) })
// A new account needs both boxes ticked: consent to health data (GDPR art. 9.2.a) and 18 or older.
const newAccount = credentials.extend({ consent: z.literal(true), adult: z.literal(true) })
// An ID token from Google, plus the nonce the web flow put in it (the iOS SDK sets its own).
const googleToken = z.object({ idToken: z.string().min(1).max(5000), nonce: z.string().max(200).nullish() })

const bearer = (header: string | undefined) => header?.match(/^Bearer (.+)$/)?.[1] ?? null

// Open routes: they work without a session (the middleware in app.ts lets /auth/* through, except /me,
// /logout and /invites, which need one).
export const publicAuthRoutes = new Hono()
  // Too many password checks at once: refuse instead of queueing (see HashBusy in accounts.ts).
  .onError((e, c) => {
    if (e instanceof HashBusy) return c.json({ error: 'too_many_attempts' }, 429)
    throw e
  })
  // `google`: the client ids the app needs for "Continua con Google" (null = not configured, no button).
  .get('/status', (c) => c.json({ needsSetup: needsSetup(), google: googleConfig() }))
  // The owner's first account. Only from the tailnet: should the users table ever be empty again (an old
  // backup restored, a new database), the first visitor from the internet must not become the owner.
  .post('/setup', zValidator('json', newAccount), async (c) => {
    if (!fromTailnet(c)) return c.json({ error: 'setup_tailnet_only' }, 403)
    const { email, password } = c.req.valid('json')
    const token = await setupOwner(email, password)
    return token ? c.json({ token }, 201) : c.json({ error: 'already_set_up' }, 409)
  })
  .post('/login', zValidator('json', z.object({ email: z.string().max(200), password: z.string().max(200) })), async (c) => {
    const { email, password } = c.req.valid('json')
    const key = normalizeEmail(email)
    if (throttled(c, key)) return c.json({ error: 'too_many_attempts' }, 429)
    const right = attempt(c, key)
    const token = await login(email, password)
    if (!token) return c.json({ error: 'wrong_credentials' }, 401)
    right()
    return c.json({ token }, 200)
  })
  .get('/invite/:code', (c) => {
    if (throttled(c)) return c.json({ error: 'too_many_attempts' }, 429)
    const right = attempt(c)
    const valid = inviteValid(c.req.param('code'))
    if (valid) right()
    return c.json({ valid })
  })
  // "Continua con Google": the Google account linked to an account, or one with the same verified email.
  .post('/google', zValidator('json', googleToken), async (c) => {
    if (throttled(c)) return c.json({ error: 'too_many_attempts' }, 429)
    const { idToken, nonce } = c.req.valid('json')
    const g = await verifyGoogle(idToken, nonce)
    if (!g) {
      attempt(c)
      return c.json({ error: 'google_invalid' }, 400)
    }
    const token = googleLogin(g)
    return token ? c.json({ token }, 200) : c.json({ error: 'google_not_registered' }, 404)
  })
  // Sign-up from an invite with Google instead of a password: the same two boxes as the form.
  .post(
    '/google/signup',
    zValidator('json', googleToken.extend({ code: z.string().min(1).max(100), consent: z.literal(true), adult: z.literal(true) })),
    async (c) => {
      if (throttled(c)) return c.json({ error: 'too_many_attempts' }, 429)
      const right = attempt(c)
      const { idToken, nonce, code } = c.req.valid('json')
      const g = await verifyGoogle(idToken, nonce)
      if (!g) return c.json({ error: 'google_invalid' }, 400)
      const r = googleSignUp(code, g)
      if (r === 'invalid') return c.json({ error: 'invite_invalid' }, 400)
      right()
      if (r === 'taken') return c.json({ error: 'email_taken' }, 409)
      return c.json(r, 201)
    },
  )
  .post('/signup', zValidator('json', newAccount.extend({ code: z.string().min(1).max(100) })), async (c) => {
    const { code, email, password } = c.req.valid('json')
    if (throttled(c)) return c.json({ error: 'too_many_attempts' }, 429)
    const right = attempt(c)
    const r = await signUp(code, email, password)
    if (r === 'invalid') return c.json({ error: 'invite_invalid' }, 400)
    right()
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
  // Change the password; every other device is signed out (a stolen session stops working).
  .post('/password', zValidator('json', z.object({ current: z.string().max(200).default(''), next: z.string().min(MIN_PASSWORD).max(200) })), async (c) => {
    const { current, next } = c.req.valid('json')
    try {
      const r = await changePassword(uid(), current, next, bearer(c.req.header('authorization'))!)
      return r === 'ok' ? c.json({ ok: true }, 200) : c.json({ error: 'wrong_password' }, 400)
    } catch (e) {
      if (e instanceof HashBusy) return c.json({ error: 'too_many_attempts' }, 429)
      throw e
    }
  })
  // Sign out every device but this one.
  .post('/logout-others', (c) => c.json({ ended: endOtherSessions(uid(), bearer(c.req.header('authorization'))!) }))
  .post('/google/link', zValidator('json', googleToken), async (c) => {
    const { idToken, nonce } = c.req.valid('json')
    const g = await verifyGoogle(idToken, nonce)
    if (!g) return c.json({ error: 'google_invalid' }, 400)
    return linkGoogle(uid(), g) === 'ok' ? c.json(getUser(uid())!, 200) : c.json({ error: 'google_taken' }, 409)
  })
  .delete('/google/link', (c) => (unlinkGoogle(uid()) === 'ok' ? c.json(getUser(uid())!, 200) : c.json({ error: 'google_no_password' }, 400)))
  // Consent asked after login (accounts made before it existed, or after the notice changed).
  .post('/consent', zValidator('json', z.object({ consent: z.literal(true), adult: z.literal(true) })), (c) => {
    giveConsent(uid())
    return c.json(getUser(uid())!)
  })
  // "Scarica i miei dati": everything, as a JSON file.
  .get('/export', (c) => {
    c.header('Content-Disposition', `attachment; filename="nunmollapp-dati-${new Date().toISOString().slice(0, 10)}.json"`)
    return c.json(exportData(uid())!)
  })
  // "Elimina account e dati": the password again, then everything goes (backups within 30 days, see /privacy).
  .post('/delete-account', zValidator('json', z.object({ password: z.string().max(200) })), async (c) => {
    try {
      if (!(await passwordMatches(uid(), c.req.valid('json').password))) return c.json({ error: 'wrong_password' }, 400)
    } catch (e) {
      if (e instanceof HashBusy) return c.json({ error: 'too_many_attempts' }, 429)
      throw e
    }
    const r = deleteAccount(uid())
    if (r === 'owner') return c.json({ error: 'owner_cannot_delete' }, 400)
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
