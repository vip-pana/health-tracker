import { afterAll, describe, expect, test } from 'bun:test'
import { ne } from 'drizzle-orm'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { exercises, invites, users } from '@/server/db/schema'

// tests/setup.ts signs every request in as user 1 (the owner); these pass their own header.
const as = (token: string | null) => ({ authorization: token ? `Bearer ${token}` : '' })
const call = (path: string, token: string | null, body?: unknown) =>
  app.request(`/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...as(token), 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
const owner = (path: string, body?: unknown) =>
  app.request(`/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body ?? {}),
  })

afterAll(() => {
  db.delete(invites).run()
  // Signing up seeds the new user's own exercise catalog: drop it with them.
  db.delete(exercises).where(ne(exercises.userId, 1)).run()
  // Sessions go with their users (cascade); user 1 and its test session stay.
  db.delete(users).where(ne(users.id, 1)).run()
})

describe('signed out', () => {
  test('only health and the auth entry points answer; everything else is 401', async () => {
    expect((await call('/health', null)).status).toBe(200)
    expect(await (await call('/auth/status', null)).json()).toMatchObject({ needsSetup: false })
    expect((await call('/plans', null)).status).toBe(401)
    expect((await call('/coach/chat', null)).status).toBe(401)
    expect((await call('/plans', 'not-a-token')).status).toBe(401)
  })

  test('the first-account setup is closed once an account exists', async () => {
    const res = await call('/auth/setup', null, { email: 'someone@example.com', password: 'abcdefgh', consent: true, adult: true })
    expect(res.status).toBe(409)
  })
})

describe('invite → sign-up → login → logout', () => {
  test('an invite works once, makes a separate non-admin account with its own exercises', async () => {
    const created = await owner('/auth/invites', {})
    expect(created.status).toBe(201)
    const { code } = (await created.json()) as { code: string }
    expect(await (await call(`/auth/invite/${code}`, null)).json()).toEqual({ valid: true })

    const signup = await call('/auth/signup', null, { code, email: ' Amico@Example.com ', password: 'password1', consent: true, adult: true })
    expect(signup.status).toBe(201)
    const { token } = (await signup.json()) as { token: string }

    // Used: neither the link nor a second sign-up work any more.
    expect(await (await call(`/auth/invite/${code}`, null)).json()).toEqual({ valid: false })
    expect(await (await call('/auth/signup', null, { code, email: 'altro@example.com', password: 'password1', consent: true, adult: true })).json()).toEqual({
      error: 'invite_invalid',
    })

    const me = (await (await call('/auth/me', token)).json()) as { id: number; email: string; isAdmin: boolean }
    expect(me).toMatchObject({ email: 'amico@example.com', isAdmin: false })
    expect(me.id).not.toBe(1)
    // Only the owner hands out invites.
    expect((await call('/auth/invites', token, {})).status).toBe(403)
    // A catalog of their own, a new profile to fill in.
    const exercises = (await (await call('/training/exercises', token)).json()) as unknown[]
    expect(exercises.length).toBeGreaterThan(10)

    // The owner sees who joined.
    const list = (await (await owner('/auth/invites')).json()) as { usedBy: string | null }[]
    expect(list.map((i) => i.usedBy)).toContain('amico@example.com')

    // Login is case-insensitive on the email; a wrong password is refused.
    const login = await call('/auth/login', null, { email: 'AMICO@example.com', password: 'password1' })
    expect(login.status).toBe(200)
    const second = ((await login.json()) as { token: string }).token
    expect((await call('/auth/login', null, { email: 'amico@example.com', password: 'sbagliata' })).status).toBe(401)

    // Logging out ends that session only.
    expect((await call('/auth/logout', second, {})).status).toBe(200)
    expect((await call('/auth/me', second)).status).toBe(401)
    expect((await call('/auth/me', token)).status).toBe(200)
  })

  test('a password shorter than 8 characters or an email already used is refused', async () => {
    const { code } = (await (await owner('/auth/invites', {})).json()) as { code: string }
    expect((await call('/auth/signup', null, { code, email: 'corta@example.com', password: 'corta', consent: true, adult: true })).status).toBe(400)
    expect(await (await call('/auth/signup', null, { code, email: 'owner@test.local', password: 'password1', consent: true, adult: true })).json()).toEqual({
      error: 'email_taken',
    })
  })

  test('after 10 wrong passwords for an email, logins wait', async () => {
    for (let i = 0; i < 10; i++) await call('/auth/login', null, { email: 'nessuno@example.com', password: 'sbagliata' })
    const res = await call('/auth/login', null, { email: 'nessuno@example.com', password: 'sbagliata' })
    expect(res.status).toBe(429)
  })
})
