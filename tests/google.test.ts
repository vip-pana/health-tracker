import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { ne } from 'drizzle-orm'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { exercises, invites, userIdentities, users } from '@/server/db/schema'
import { useGoogleKeysForTests } from '@/server/auth/google'
import { lastCode, loginWithCode, outbox, settle } from './helpers'

// Tokens signed with a key of ours, accepted in place of Google's for these tests.
const WEB = 'web-client.apps.googleusercontent.com'
let sign: (claims: Record<string, unknown>) => Promise<string>

beforeAll(async () => {
  process.env.GOOGLE_WEB_CLIENT_ID = WEB
  process.env.GOOGLE_IOS_CLIENT_ID = 'ios-client.apps.googleusercontent.com'
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  useGoogleKeysForTests({ keys: [{ ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256' }] })
  sign = (claims) =>
    new SignJWT({ email_verified: true, ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setIssuer('https://accounts.google.com')
      .setAudience((claims.aud as string) ?? WEB)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey)
})

afterAll(() => {
  delete process.env.GOOGLE_WEB_CLIENT_ID
  delete process.env.GOOGLE_IOS_CLIENT_ID
  db.delete(userIdentities).run()
  db.delete(invites).run()
  db.delete(exercises).where(ne(exercises.userId, 1)).run()
  db.delete(users).where(ne(users.id, 1)).run()
})

const call = (path: string, body: unknown, token?: string | null, method = 'POST') =>
  app.request(`/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token !== undefined && { authorization: token ? `Bearer ${token}` : '' }) },
    body: JSON.stringify(body),
  })

describe('Continua con Google', () => {
  test('status hands out the client ids for the button', async () => {
    const res = await app.request('/api/auth/status', { headers: { authorization: '' } })
    expect(await res.json()).toMatchObject({ google: { webClientId: WEB, iosClientId: 'ios-client.apps.googleusercontent.com' } })
  })

  test('tokens that are not ours are refused: wrong audience, unverified email, wrong nonce, garbage', async () => {
    for (const idToken of [
      await sign({ sub: 'x', email: 'x@gmail.com', aud: 'someone-else' }),
      await sign({ sub: 'x', email: 'x@gmail.com', email_verified: false }),
      'not.a.jwt',
    ])
      expect(await (await call('/auth/google', { idToken }, null)).json()).toEqual({ error: 'google_invalid' })
    const withNonce = await sign({ sub: 'x', email: 'x@gmail.com', nonce: 'n1' })
    expect((await call('/auth/google', { idToken: withNonce, nonce: 'n2' }, null)).status).toBe(400)
  })

  test('an unknown Google account cannot get in without an invite', async () => {
    const idToken = await sign({ sub: 'stranger', email: 'stranger@gmail.com' })
    expect(await (await call('/auth/google', { idToken }, null)).json()).toEqual({ error: 'google_not_registered' })
  })

  test('sign-up from an invite with Google, then sign in with it; unlinking leaves the email code', async () => {
    const { code } = (await (await call('/auth/invites', {})).json()) as { code: string }
    const idToken = await sign({ sub: 'friend-1', email: 'Friend@Gmail.com' })
    const signup = await call('/auth/google/signup', { idToken, code, consent: true, adult: true }, null)
    expect(signup.status).toBe(201)
    const { token } = (await signup.json()) as { token: string }
    const me = (await (await app.request('/api/auth/me', { headers: { authorization: `Bearer ${token}` } })).json()) as Record<string, unknown>
    expect(me).toMatchObject({ email: 'friend@gmail.com', isAdmin: false, google: 'friend@gmail.com' })
    await settle()
    // Signing up is no "new sign-in": no email.
    expect(outbox.some((e) => e.to === 'friend@gmail.com')).toBe(false)

    // The iOS app's token (other audience) signs in too, and the account hears about it.
    const fromIos = await sign({ sub: 'friend-1', email: 'friend@gmail.com', aud: 'ios-client.apps.googleusercontent.com' })
    expect((await call('/auth/google', { idToken: fromIos }, null)).status).toBe(200)
    await settle()
    expect(outbox.findLast((e) => e.to === 'friend@gmail.com')).toMatchObject({ subject: 'Nuovo accesso al tuo account NunMollapp' })
    expect(outbox.findLast((e) => e.to === 'friend@gmail.com')!.text).toContain('con Google')
    // Unlinking is always allowed: the emailed code still gets them in.
    expect(await (await call('/auth/google/link', {}, token, 'DELETE')).json()).toMatchObject({ google: null })
    expect(await loginWithCode('friend@gmail.com')).toBeTruthy()
  })

  test('the owner links Google from Impostazioni; the same Google account cannot be linked twice', async () => {
    const idToken = await sign({ sub: 'owner-google', email: 'owner@gmail.com' })
    const linked = await call('/auth/google/link', { idToken })
    expect(await linked.json()).toMatchObject({ id: 1, google: 'owner@gmail.com' })
    expect((await call('/auth/google', { idToken }, null)).status).toBe(200)

    const { code } = (await (await call('/auth/invites', {})).json()) as { code: string }
    expect(await (await call('/auth/google/signup', { idToken, code, consent: true, adult: true }, null)).json()).toEqual({ error: 'email_taken' })

    expect(await (await call('/auth/google/link', {}, undefined, 'DELETE')).json()).toMatchObject({ google: null })
  })

  test('a Google account with the same verified email as an existing account signs into it and gets linked', async () => {
    const idToken = await sign({ sub: 'owner-by-email', email: 'owner@test.local' })
    const res = await call('/auth/google', { idToken }, null)
    expect(res.status).toBe(200)
    expect(
      db
        .select()
        .from(userIdentities)
        .all()
        .some((i) => i.userId === 1 && i.subject === 'owner-by-email'),
    ).toBe(true)
  })

  test('Google sign-up needs the same two consent boxes as the form', async () => {
    const { code } = (await (await call('/auth/invites', {})).json()) as { code: string }
    const idToken = await sign({ sub: 'no-consent', email: 'noconsent@gmail.com' })
    expect((await call('/auth/google/signup', { idToken, code }, null)).status).toBe(400)
    expect((await call('/auth/google/signup', { idToken, code, consent: true }, null)).status).toBe(400)
  })

  test('an account made with Google deletes itself with an emailed code, Google link included', async () => {
    const { code } = (await (await call('/auth/invites', {})).json()) as { code: string }
    const idToken = await sign({ sub: 'deletes-itself', email: 'deletes@gmail.com' })
    const { token } = (await (await call('/auth/google/signup', { idToken, code, consent: true, adult: true }, null)).json()) as { token: string }
    await call('/auth/delete-account/start', {}, token)
    await settle()
    expect(await (await call('/auth/delete-account', { code: lastCode('deletes@gmail.com').code }, token)).json()).toEqual({ ok: true })
    expect(
      db
        .select()
        .from(userIdentities)
        .all()
        .some((i) => i.subject === 'deletes-itself'),
    ).toBe(false)
  })
})
