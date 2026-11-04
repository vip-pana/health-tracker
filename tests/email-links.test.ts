import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { eq, ne } from 'drizzle-orm'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { emailTokens, exercises, invites, users } from '@/server/db/schema'
import { useEmailSenderForTests, type Email } from '@/server/email'

// Emails are caught here instead of being sent; links are read back from their text.
const outbox: Email[] = []
beforeAll(() => {
  process.env.PUBLIC_URL = 'https://nunmollapp.test'
  useEmailSenderForTests(async (e) => void outbox.push(e))
})
afterAll(() => {
  delete process.env.PUBLIC_URL
  db.delete(emailTokens).run()
  db.delete(invites).run()
  db.delete(exercises).where(ne(exercises.userId, 1)).run()
  db.delete(users).where(ne(users.id, 1)).run()
})

const post = (path: string, body: unknown, token: string | null = null) =>
  app.request(`/api${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: token ? `Bearer ${token}` : '' },
    body: JSON.stringify(body),
  })
const me = async (token: string) =>
  (await (await app.request('/api/auth/me', { headers: { authorization: `Bearer ${token}` } })).json()) as Record<string, unknown>
const linkIn = (e: Email | undefined, path: string) => e?.text.match(new RegExp(`https://nunmollapp\\.test/${path}/([\\w-]+)`))?.[1]
const settle = () => new Promise((r) => setTimeout(r, 10))

async function friend(email: string) {
  const { code } = (await (await app.request('/api/auth/invites', { method: 'POST' })).json()) as { code: string }
  const { token } = (await (await post('/auth/signup', { code, email, password: 'password1', consent: true, adult: true })).json()) as { token: string }
  await settle()
  return token
}

describe('email confirmation', () => {
  test('sign-up sends a confirmation link; opening it marks the address as confirmed', async () => {
    const token = await friend('conferma@example.com')
    expect(await me(token)).toMatchObject({ emailVerified: false })
    const mail = outbox.findLast((e) => e.to === 'conferma@example.com')
    expect(mail?.subject).toContain('Conferma')
    const link = linkIn(mail, 'verifica')!
    expect((await post('/auth/verify-email', { token: link })).status).toBe(200)
    expect(await me(token)).toMatchObject({ emailVerified: true })
    // A link works once.
    expect(await (await post('/auth/verify-email', { token: link })).json()).toEqual({ error: 'link_invalid' })
  })

  test('"Invia di nuovo": a fresh link, at most 3 an hour', async () => {
    const token = await friend('rinvio@example.com')
    // The sign-up email counts as the first of the hour.
    expect((await post('/auth/verify-email/send', {}, token)).status).toBe(200)
    expect((await post('/auth/verify-email/send', {}, token)).status).toBe(200)
    expect(await (await post('/auth/verify-email/send', {}, token)).json()).toEqual({ error: 'too_many_emails' })
  })
})

describe('password reset', () => {
  test('the same answer whether the address exists or not; an email only for real accounts', async () => {
    const before = outbox.length
    expect(await (await post('/auth/forgot', { email: 'nessuno@example.com' })).json()).toEqual({ ok: true })
    await settle()
    expect(outbox.length).toBe(before)
  })

  test('link → new password: old password and other sessions stop working, the address counts as confirmed', async () => {
    const old = await friend('dimenticata@example.com')
    expect((await post('/auth/forgot', { email: ' Dimenticata@Example.com ' })).status).toBe(200)
    await settle()
    const link = linkIn(
      outbox.findLast((e) => e.to === 'dimenticata@example.com' && e.subject.includes('Reimposta')),
      'reimposta',
    )!
    expect(await (await app.request(`/api/auth/reset/${link}`, { headers: { authorization: '' } })).json()).toEqual({ valid: true })
    expect((await post('/auth/reset', { token: link, password: 'corta' })).status).toBe(400)

    const res = await post('/auth/reset', { token: link, password: 'nuova-password' })
    expect(res.status).toBe(200)
    const { token } = (await res.json()) as { token: string }
    expect(await me(token)).toMatchObject({ email: 'dimenticata@example.com', emailVerified: true })
    expect((await app.request('/api/auth/me', { headers: { authorization: `Bearer ${old}` } })).status).toBe(401)
    expect((await post('/auth/login', { email: 'dimenticata@example.com', password: 'password1' })).status).toBe(401)
    expect((await post('/auth/login', { email: 'dimenticata@example.com', password: 'nuova-password' })).status).toBe(200)
    // Used up.
    expect(await (await post('/auth/reset', { token: link, password: 'altra-password' })).json()).toEqual({ error: 'link_invalid' })
  })

  test('a newer link cancels the older one; an expired link does nothing', async () => {
    await friend('due-link@example.com')
    await post('/auth/forgot', { email: 'due-link@example.com' })
    await settle()
    const first = linkIn(
      outbox.findLast((e) => e.to === 'due-link@example.com' && e.subject.includes('Reimposta')),
      'reimposta',
    )!
    await post('/auth/forgot', { email: 'due-link@example.com' })
    await settle()
    const second = linkIn(
      outbox.findLast((e) => e.to === 'due-link@example.com' && e.subject.includes('Reimposta')),
      'reimposta',
    )!
    expect(first).not.toBe(second)
    expect(await (await post('/auth/reset', { token: first, password: 'password-nuova' })).json()).toEqual({ error: 'link_invalid' })
    const user = db.select().from(users).where(eq(users.email, 'due-link@example.com')).get()!
    db.update(emailTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(emailTokens.userId, user.id))
      .run()
    expect(await (await post('/auth/reset', { token: second, password: 'password-nuova' })).json()).toEqual({ error: 'link_invalid' })
  })
})
