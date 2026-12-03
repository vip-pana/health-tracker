import { Hono, type Context } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import {
  confirmDelete,
  createInvite,
  endOtherSessions,
  endSession,
  endSessionById,
  finishEmailChange,
  finishWithCode,
  finishWithLink,
  getUser,
  googleLogin,
  googleSignUp,
  inviteValid,
  linkGoogle,
  listInvites,
  listSessions,
  nameSession,
  needsSetup,
  normalizeEmail,
  setupOwner,
  startDelete,
  startEmailChange,
  startLogin,
  startSignUp,
  unlinkGoogle,
} from '../auth/accounts'
import { uid } from '../auth/user'
import { locale } from '../i18n'
import { serverToday } from '../profile'
import { googleConfig, verifyGoogle } from '../auth/google'
import { sendCodeEmail, sendEmailChangedNotice, sendNewSignInNotice, type SignInMethod } from '../auth/emails'
import { deleteAccount, exportData, giveConsent } from '../auth/privacy'
import { attempt, fromTailnet, throttled } from '../auth/throttle'

/*
  Sign-in without passwords: a 6-digit code (or the link) by email, or Google. Every open route is behind
  the per-address limits of auth/throttle.ts; a wrong code also counts against the code itself (5 tries).
*/

// Phones' autocomplete may add spaces around the email: trimmed before it is checked.
const email = z.string().trim().pipe(z.email().max(200))
const code6 = z
  .string()
  .trim()
  .regex(/^\d{6}$/)
// A new account needs both boxes ticked: consent to health data (GDPR art. 9.2.a) and 18 or older.
const boxes = { consent: z.literal(true), adult: z.literal(true) }
// An ID token from Google, plus the nonce the web flow put in it (the iOS SDK sets its own).
const googleToken = z.object({ idToken: z.string().min(1).max(5000), nonce: z.string().max(200).nullish() })

const bearer = (header: string | undefined) => header?.match(/^Bearer (.+)$/)?.[1] ?? null

/*
  A session just started: it gets its device's name and, when it is a sign-in to an existing account
  (not a new one), the account hears about it by email: who has your code (or your Google account) can
  get in, and this is how you find out. Sign-ins are rare (sessions last 180 days), so it is no noise.
*/
function started(c: Context, token: string, method: SignInMethod | null) {
  const session = nameSession(token, c.req.header('user-agent'))
  const user = session && method ? getUser(session.userId) : undefined
  if (user) void sendNewSignInNotice(user.email, session!.device, method!)
}

// The end of a code or link: a session, or why not.
function sessionOr(c: Context, r: 'invalid' | 'taken' | { token: string; signUp: boolean }, right: () => void) {
  if (r === 'invalid') return c.json({ error: 'code_invalid' }, 400)
  right()
  if (r === 'taken') return c.json({ error: 'email_taken' }, 409)
  started(c, r.token, r.signUp ? null : 'email')
  return c.json({ token: r.token }, 200)
}

// Open routes: they work without a session (the middleware in app.ts lets /auth/* through, except the
// signed-in ones below).
export const publicAuthRoutes = new Hono()
  // `google`: the client ids the app needs for "Continua con Google" (null = not configured, no button).
  .get('/status', (c) => c.json({ needsSetup: needsSetup(), google: googleConfig() }))
  // The owner's first account. Only from the tailnet: should the users table ever be empty again (an old
  // backup restored, a new database), the first visitor from the internet must not become the owner.
  .post('/setup', zValidator('json', z.object({ email, ...boxes })), (c) => {
    if (!fromTailnet(c)) return c.json({ error: 'setup_tailnet_only' }, 403)
    const token = setupOwner(c.req.valid('json').email)
    if (!token) return c.json({ error: 'already_set_up' }, 409)
    started(c, token, null)
    return c.json({ token }, 201)
  })
  // Sign-in, step 1: the code by email. Always the same answer, so nobody learns who has an account; the
  // email goes out in the background (same timing either way), at most 3 an hour per address.
  .post('/email/start', zValidator('json', z.object({ email })), (c) => {
    if (throttled(c)) return c.json({ error: 'too_many_attempts' }, 429)
    // Only addresses without an account count against this address (someone trying emails at random);
    // a real account is protected by its own cap of 3 codes an hour.
    const right = attempt(c)
    const address = c.req.valid('json').email
    const sent = startLogin(address)
    if (sent) {
      right()
      void sendCodeEmail(c, normalizeEmail(address), 'login', sent)
    }
    return c.json({ ok: true })
  })
  // Sign-in, step 2: the code typed in the app.
  .post('/email/verify', zValidator('json', z.object({ email, code: code6 })), (c) => {
    const { email: address, code } = c.req.valid('json')
    if (throttled(c, normalizeEmail(address))) return c.json({ error: 'too_many_attempts' }, 429)
    return sessionOr(c, finishWithCode('login', address, code), attempt(c, normalizeEmail(address)))
  })
  // The link in the email (sign-in or sign-up, whichever it was sent for).
  .post('/email/link', zValidator('json', z.object({ token: z.string().min(1).max(200) })), (c) => {
    if (throttled(c)) return c.json({ error: 'too_many_attempts' }, 429)
    return sessionOr(c, finishWithLink(c.req.valid('json').token), attempt(c))
  })
  .get('/invite/:code', (c) => {
    if (throttled(c)) return c.json({ error: 'too_many_attempts' }, 429)
    const right = attempt(c)
    const valid = inviteValid(c.req.param('code'))
    if (valid) right()
    return c.json({ valid })
  })
  // Sign-up from an invite, step 1: email + the two boxes; the code is sent, nothing is created yet.
  .post('/signup/start', zValidator('json', z.object({ code: z.string().min(1).max(100), email, ...boxes })), (c) => {
    if (throttled(c)) return c.json({ error: 'too_many_attempts' }, 429)
    const right = attempt(c)
    const { code, email: address } = c.req.valid('json')
    const r = startSignUp(code, address)
    if (r === 'invalid') return c.json({ error: 'invite_invalid' }, 400)
    right()
    if (r === 'taken') return c.json({ error: 'email_taken' }, 409)
    if (r === 'busy') return c.json({ error: 'too_many_emails' }, 429)
    void sendCodeEmail(c, normalizeEmail(address), 'signup', r)
    return c.json({ ok: true })
  })
  // Sign-up, step 2: the code creates the account (consented and verified) and signs it in.
  .post('/signup/verify', zValidator('json', z.object({ email, code: code6 })), (c) => {
    const { email: address, code } = c.req.valid('json')
    if (throttled(c, normalizeEmail(address))) return c.json({ error: 'too_many_attempts' }, 429)
    return sessionOr(c, finishWithCode('signup', address, code), attempt(c, normalizeEmail(address)))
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
    if (!token) return c.json({ error: 'google_not_registered' }, 404)
    started(c, token, 'google')
    return c.json({ token }, 200)
  })
  // Sign-up from an invite with Google: the same two boxes as with the email.
  .post('/google/signup', zValidator('json', googleToken.extend({ code: z.string().min(1).max(100), ...boxes })), async (c) => {
    if (throttled(c)) return c.json({ error: 'too_many_attempts' }, 429)
    const right = attempt(c)
    const { idToken, nonce, code } = c.req.valid('json')
    const g = await verifyGoogle(idToken, nonce)
    if (!g) return c.json({ error: 'google_invalid' }, 400)
    const r = googleSignUp(code, g)
    if (r === 'invalid') return c.json({ error: 'invite_invalid' }, 400)
    right()
    if (r === 'taken') return c.json({ error: 'email_taken' }, 409)
    started(c, r.token, null)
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
  // Sign out every device but this one.
  .post('/logout-others', (c) => c.json({ ended: endOtherSessions(uid(), bearer(c.req.header('authorization'))!) }))
  // "Dispositivi": where the account is signed in (no tokens, only which one is this).
  .get('/sessions', (c) => c.json(listSessions(uid(), bearer(c.req.header('authorization'))!)))
  // Sign out one of the others (this one signs out with /logout).
  .delete('/sessions/:id', (c) =>
    endSessionById(uid(), Number(c.req.param('id')), bearer(c.req.header('authorization'))!) ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404),
  )
  .post('/google/link', zValidator('json', googleToken), async (c) => {
    const { idToken, nonce } = c.req.valid('json')
    const g = await verifyGoogle(idToken, nonce)
    if (!g) return c.json({ error: 'google_invalid' }, 400)
    return linkGoogle(uid(), g) === 'ok' ? c.json(getUser(uid())!, 200) : c.json({ error: 'google_taken' }, 409)
  })
  .delete('/google/link', (c) => {
    unlinkGoogle(uid())
    return c.json(getUser(uid())!)
  })
  // "Cambia email", step 1: a code to the new address. Same limits as signing in: the address counts
  // as a wrong guess when it belongs to another account (otherwise this would tell who has one).
  .post('/email-change/start', zValidator('json', z.object({ email })), (c) => {
    if (throttled(c)) return c.json({ error: 'too_many_attempts' }, 429)
    const right = attempt(c)
    const address = normalizeEmail(c.req.valid('json').email)
    const r = startEmailChange(uid(), address)
    if (r === 'taken') return c.json({ error: 'email_taken' }, 409)
    right()
    if (r === 'same') return c.json({ error: 'email_same' }, 400)
    if (r === 'busy') return c.json({ error: 'too_many_emails' }, 429)
    void sendCodeEmail(c, address, 'email_change', r)
    return c.json({ ok: true })
  })
  // Step 2: the code makes it the account's email. Only this device stays signed in, and the old
  // address hears about it (with whom to write to if it was not you).
  .post('/email-change', zValidator('json', z.object({ email, code: code6 })), (c) => {
    const { email: address, code } = c.req.valid('json')
    if (throttled(c, normalizeEmail(address))) return c.json({ error: 'too_many_attempts' }, 429)
    const right = attempt(c, normalizeEmail(address))
    const r = finishEmailChange(uid(), address, code)
    if (r === 'invalid') return c.json({ error: 'code_invalid' }, 400)
    right()
    if (r === 'taken') return c.json({ error: 'email_taken' }, 409)
    endOtherSessions(uid(), bearer(c.req.header('authorization'))!)
    void sendEmailChangedNotice(r.from, r.to)
    return c.json(getUser(uid())!)
  })
  // Consent asked after login (accounts made before it existed, or after the notice changed).
  .post('/consent', zValidator('json', z.object(boxes)), (c) => {
    giveConsent(uid())
    return c.json(getUser(uid())!)
  })
  // "Scarica i miei dati": everything, as a JSON file.
  .get('/export', (c) => {
    c.header('Content-Disposition', `attachment; filename="nunmollapp-${locale() === 'en' ? 'data' : 'dati'}-${serverToday()}.json"`)
    return c.json(exportData(uid())!)
  })
  // "Elimina account e dati", step 1: a confirmation code to the account's email.
  .post('/delete-account/start', (c) => {
    const sent = startDelete(uid())
    if (!sent) return c.json({ error: 'too_many_emails' }, 429)
    void sendCodeEmail(c, getUser(uid())!.email, 'delete', sent)
    return c.json({ ok: true })
  })
  // Step 2: the code, then everything goes (backups within 30 days, see /privacy).
  .post('/delete-account', zValidator('json', z.object({ code: code6 })), (c) => {
    if (!confirmDelete(uid(), c.req.valid('json').code)) return c.json({ error: 'code_invalid' }, 400)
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
