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

// Its own address, so wrong guesses here never count against other test files.
const ip = { 'cf-connecting-ip': '192.0.2.77' }
const me = async (token: string) =>
  (await (await app.request('/api/auth/me', { headers: { authorization: `Bearer ${token}` } })).json()) as Record<string, unknown>
const start = (token: string, email: string) => post('/auth/email-change/start', { email }, token, ip)
const confirm = (token: string, email: string, code: string) => post('/auth/email-change', { email, code }, token, ip)

describe('changing the account email', () => {
  test('a code to the new address; the change signs out the other devices and tells the old address', async () => {
    const { token } = await signUpFriend('vecchia@example.com')
    const other = (await loginWithCode('vecchia@example.com'))!
    expect(await (await start(token, ' Nuova@Example.com ')).json()).toEqual({ ok: true })
    await settle()
    const { code, mail } = lastCode('nuova@example.com')
    expect(mail?.subject).toContain('usare questa email')
    expect(mail?.text).not.toContain('/entra/')
    // Nothing changes until the code comes back.
    expect(await me(token)).toMatchObject({ email: 'vecchia@example.com' })

    const res = await confirm(token, 'nuova@example.com', code!)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ email: 'nuova@example.com' })
    expect(await me(token)).toMatchObject({ email: 'nuova@example.com' })
    expect((await app.request('/api/auth/me', { headers: { authorization: `Bearer ${other}` } })).status).toBe(401)
    await settle()
    const notice = outbox.findLast((e) => e.to === 'vecchia@example.com')!
    expect(notice.subject).toContain('è cambiata')
    expect(notice.text).toContain('nuova@example.com')
    expect(notice.text).toContain('privacy@nunmollapp.com')

    // Signing in now works with the new address only.
    expect(await loginWithCode('nuova@example.com')).toBeTruthy()
    expect(await loginWithCode('vecchia@example.com')).toBeUndefined()
  })

  test('an address of another account, or your own, is refused', async () => {
    const { token } = await signUpFriend('primo@example.com')
    await signUpFriend('secondo@example.com')
    expect(await (await start(token, 'Secondo@example.com')).json()).toEqual({ error: 'email_taken' })
    expect(await (await start(token, 'primo@example.com')).json()).toEqual({ error: 'email_same' })
  })

  test('a wrong or expired code changes nothing', async () => {
    const { token, id } = await signUpFriend('codici@example.com')
    await start(token, 'codici-nuova@example.com')
    await settle()
    const right = lastCode('codici-nuova@example.com').code!
    expect(await (await confirm(token, 'codici-nuova@example.com', right === '000000' ? '111111' : '000000')).json()).toEqual({ error: 'code_invalid' })
    db.update(emailTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(emailTokens.userId, id))
      .run()
    expect(await (await confirm(token, 'codici-nuova@example.com', right)).json()).toEqual({ error: 'code_invalid' })
    expect(await me(token)).toMatchObject({ email: 'codici@example.com' })
  })

  test('codes still open for the old address stop working', async () => {
    const { token } = await signUpFriend('aperti@example.com')
    await post('/auth/email/start', { email: 'aperti@example.com' })
    await settle()
    const login = lastCode('aperti@example.com').code!
    await start(token, 'aperti-nuova@example.com')
    await settle()
    expect((await confirm(token, 'aperti-nuova@example.com', lastCode('aperti-nuova@example.com').code!)).status).toBe(200)
    expect(await (await post('/auth/email/verify', { email: 'aperti@example.com', code: login })).json()).toEqual({ error: 'code_invalid' })
  })

  test('one user cannot use the code another user asked for', async () => {
    const a = await signUpFriend('utente-a@example.com')
    const b = await signUpFriend('utente-b@example.com')
    await start(a.token, 'contesa@example.com')
    await settle()
    const code = lastCode('contesa@example.com').code!
    expect(await (await confirm(b.token, 'contesa@example.com', code)).json()).toEqual({ error: 'code_invalid' })
    // A's code is still good.
    expect((await confirm(a.token, 'contesa@example.com', code)).status).toBe(200)
  })

  test('the address is taken while the code was on its way: refused', async () => {
    const { token } = await signUpFriend('lento@example.com')
    await start(token, 'presa@example.com')
    await settle()
    const code = lastCode('presa@example.com').code!
    await signUpFriend('presa@example.com')
    expect(await (await confirm(token, 'presa@example.com', code)).json()).toEqual({ error: 'email_taken' })
    expect(await me(token)).toMatchObject({ email: 'lento@example.com' })
  })
})
