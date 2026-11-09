import { afterAll, describe, expect, test } from 'bun:test'
import { eq, ne } from 'drizzle-orm'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { emailTokens, exercises, invites, users } from '@/server/db/schema'
import { lastCode, loginWithCode, outbox, post, settle, signUpFriend } from './helpers'

afterAll(() => {
  db.delete(emailTokens).run()
  db.delete(invites).run()
  db.delete(exercises).where(ne(exercises.userId, 1)).run()
  db.delete(users).where(ne(users.id, 1)).run()
})

const me = async (token: string) =>
  (await (await app.request('/api/auth/me', { headers: { authorization: `Bearer ${token}` } })).json()) as Record<string, unknown>

describe('sign-up with an emailed code', () => {
  test('the account exists only once the code is confirmed; the invite is used then', async () => {
    const { code: invite } = (await (await app.request('/api/auth/invites', { method: 'POST' })).json()) as { code: string }
    expect(await (await post('/auth/signup/start', { code: invite, email: 'Nuovo@Example.com', consent: true, adult: true })).json()).toEqual({ ok: true })
    await settle()
    expect(db.select().from(users).where(eq(users.email, 'nuovo@example.com')).all()).toHaveLength(0)
    const { code, mail } = lastCode('nuovo@example.com')
    expect(mail?.subject).toContain('iscriverti')
    expect(mail?.text).toContain(code!)
    expect(mail?.text).toContain('/entra/')
    // The invite is still open while the code is pending: a typo in the email does not burn it.
    expect(await (await app.request(`/api/auth/invite/${invite}`, { headers: { authorization: '' } })).json()).toEqual({ valid: true })

    const res = await post('/auth/signup/verify', { email: 'nuovo@example.com', code })
    expect(res.status).toBe(200)
    const { token } = (await res.json()) as { token: string }
    expect(await me(token)).toMatchObject({ email: 'nuovo@example.com', isAdmin: false, needsConsent: false })
    expect(db.select().from(users).where(eq(users.email, 'nuovo@example.com')).get()?.emailVerifiedAt).toBeTruthy()
    expect(await (await app.request(`/api/auth/invite/${invite}`, { headers: { authorization: '' } })).json()).toEqual({ valid: false })
  })

  test('no code without both boxes ticked; an email already registered is refused', async () => {
    const { code: invite } = (await (await app.request('/api/auth/invites', { method: 'POST' })).json()) as { code: string }
    for (const extra of [{}, { consent: true }, { adult: true }])
      expect((await post('/auth/signup/start', { code: invite, email: 'nobox@example.com', ...extra })).status).toBe(400)
    expect(await (await post('/auth/signup/start', { code: invite, email: 'owner@test.local', consent: true, adult: true })).json()).toEqual({
      error: 'email_taken',
    })
  })

  test('the link in the email works as well as the code (and only once)', async () => {
    const { code: invite } = (await (await app.request('/api/auth/invites', { method: 'POST' })).json()) as { code: string }
    await post('/auth/signup/start', { code: invite, email: 'link@example.com', consent: true, adult: true })
    await settle()
    const { link } = lastCode('link@example.com')
    const res = await post('/auth/email/link', { token: link })
    expect(res.status).toBe(200)
    expect(await me(((await res.json()) as { token: string }).token)).toMatchObject({ email: 'link@example.com' })
    expect(await (await post('/auth/email/link', { token: link })).json()).toEqual({ error: 'code_invalid' })
  })
})

describe('sign-in with an emailed code', () => {
  test('same answer whether the email exists or not; an email only for real accounts', async () => {
    const before = outbox.length
    expect(await (await post('/auth/email/start', { email: 'nessuno@example.com' })).json()).toEqual({ ok: true })
    await settle()
    expect(outbox.length).toBe(before)
  })

  test('code → session; a code works once; the newest code replaces the older one', async () => {
    await signUpFriend('accesso@example.com')
    await post('/auth/email/start', { email: 'accesso@example.com' })
    await settle()
    const first = lastCode('accesso@example.com').code!
    await post('/auth/email/start', { email: ' Accesso@Example.com ' })
    await settle()
    const second = lastCode('accesso@example.com').code!
    if (first !== second)
      expect(await (await post('/auth/email/verify', { email: 'accesso@example.com', code: first })).json()).toEqual({ error: 'code_invalid' })
    const res = await post('/auth/email/verify', { email: 'accesso@example.com', code: second })
    expect(res.status).toBe(200)
    expect(await (await post('/auth/email/verify', { email: 'accesso@example.com', code: second })).json()).toEqual({ error: 'code_invalid' })
  })

  test('5 wrong codes and the code is gone, even if the sixth try is right', async () => {
    await signUpFriend('tentativi@example.com')
    await post('/auth/email/start', { email: 'tentativi@example.com' })
    await settle()
    const right = lastCode('tentativi@example.com').code!
    const wrong = right === '000000' ? '111111' : '000000'
    for (let i = 0; i < 5; i++) expect((await post('/auth/email/verify', { email: 'tentativi@example.com', code: wrong })).status).toBe(400)
    expect(await (await post('/auth/email/verify', { email: 'tentativi@example.com', code: right })).json()).toEqual({ error: 'code_invalid' })
  })

  test('an expired code does nothing; at most 3 codes an hour per address', async () => {
    const { id } = await signUpFriend('scaduto@example.com')
    await post('/auth/email/start', { email: 'scaduto@example.com' })
    await settle()
    const code = lastCode('scaduto@example.com').code!
    db.update(emailTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(emailTokens.userId, id))
      .run()
    expect(await (await post('/auth/email/verify', { email: 'scaduto@example.com', code })).json()).toEqual({ error: 'code_invalid' })
    const before = outbox.length
    await post('/auth/email/start', { email: 'scaduto@example.com' })
    await post('/auth/email/start', { email: 'scaduto@example.com' })
    await post('/auth/email/start', { email: 'scaduto@example.com' })
    await settle()
    // One code already sent this hour: two more go out, the third request sends nothing.
    expect(outbox.length - before).toBe(2)
  })

  test('someone guessing your code from one address does not lock you out from another', async () => {
    await signUpFriend('vittima@example.com')
    await post('/auth/email/start', { email: 'vittima@example.com' })
    await settle()
    for (let i = 0; i < 10; i++) await post('/auth/email/verify', { email: 'vittima@example.com', code: '999999' }, null, { 'cf-connecting-ip': '192.0.2.50' })
    expect((await post('/auth/email/verify', { email: 'vittima@example.com', code: '999999' }, null, { 'cf-connecting-ip': '192.0.2.50' })).status).toBe(429)
    const token = await loginWithCode('vittima@example.com', { 'cf-connecting-ip': '192.0.2.51' })
    expect(token).toBeTruthy()
  })

  test('the owner’s first account only from the tailnet', async () => {
    const res = await post('/auth/setup', { email: 'x@example.com', consent: true, adult: true }, null, { 'cf-connecting-ip': '192.0.2.1' })
    expect(await res.json()).toEqual({ error: 'setup_tailnet_only' })
    expect((await post('/auth/setup', { email: 'x@example.com', consent: true, adult: true })).status).toBe(409)
  })

  test('"Esci dagli altri dispositivi" ends every session but this one', async () => {
    await signUpFriend('dispositivi@example.com')
    const a = (await loginWithCode('dispositivi@example.com'))!
    const b = (await loginWithCode('dispositivi@example.com'))!
    expect((await (await post('/auth/logout-others', {}, b)).json()) as { ended: number }).toMatchObject({ ended: 2 })
    expect((await app.request('/api/auth/me', { headers: { authorization: `Bearer ${a}` } })).status).toBe(401)
    expect((await app.request('/api/auth/me', { headers: { authorization: `Bearer ${b}` } })).status).toBe(200)
  })
})

describe('email language', () => {
  test('the email follows the app’s Accept-Language: English when asked, Italian by default', async () => {
    const en = { 'accept-language': 'en-GB,en;q=0.9' }
    await signUpFriend('english@example.com', en)
    const signup = outbox.find((e) => e.to === 'english@example.com')!
    expect(signup.subject).toMatch(/^\d{6} is your code to sign up for NunMollapp$/)
    expect(signup.text).toStartWith('Hi,')
    expect(signup.text).toContain('Or open this link:')

    await post('/auth/email/start', { email: 'english@example.com' }, null, en)
    await settle()
    expect(lastCode('english@example.com').mail?.subject).toMatch(/is your code to sign in to NunMollapp$/)

    await post('/auth/email/start', { email: 'english@example.com' })
    await settle()
    const { mail } = lastCode('english@example.com')
    expect(mail?.subject).toMatch(/è il tuo codice per entrare in NunMollapp$/)
    expect(mail?.text).toStartWith('Ciao,')
  })
})
