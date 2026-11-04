import { afterAll, describe, expect, test } from 'bun:test'
import { ne } from 'drizzle-orm'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { emailTokens, exercises, invites, users } from '@/server/db/schema'
import { loginWithCode, post, signUpFriend } from './helpers'

// tests/setup.ts signs every request in as user 1 (the owner); these pass their own header.
const get = (path: string, token: string | null) => app.request(`/api${path}`, { headers: { authorization: token ? `Bearer ${token}` : '' } })

afterAll(() => {
  db.delete(emailTokens).run()
  db.delete(invites).run()
  // Signing up seeds the new user's own exercise catalog: drop it with them.
  db.delete(exercises).where(ne(exercises.userId, 1)).run()
  // Sessions go with their users (cascade); user 1 and its test session stay.
  db.delete(users).where(ne(users.id, 1)).run()
})

describe('signed out', () => {
  test('only health and the auth entry points answer; everything else is 401', async () => {
    expect((await get('/health', null)).status).toBe(200)
    expect(await (await get('/auth/status', null)).json()).toMatchObject({ needsSetup: false })
    expect((await get('/plans', null)).status).toBe(401)
    expect((await get('/coach/chat', null)).status).toBe(401)
    expect((await get('/plans', 'not-a-token')).status).toBe(401)
  })

  test('no password routes any more', async () => {
    for (const path of ['/auth/login', '/auth/signup', '/auth/forgot', '/auth/reset', '/auth/password'])
      expect((await post(path, { email: 'x@example.com', password: 'password1' })).status).toBe(401)
  })
})

describe('invite → sign-up → sign-in → logout', () => {
  test('an invite makes a separate non-admin account with its own exercises; only the owner invites', async () => {
    const { token, id } = await signUpFriend('amico@example.com')
    expect(id).not.toBe(1)
    expect(await (await get('/auth/me', token)).json()).toMatchObject({ email: 'amico@example.com', isAdmin: false })
    expect((await post('/auth/invites', {}, token)).status).toBe(403)
    const exercisesOfFriend = (await (await get('/training/exercises', token)).json()) as unknown[]
    expect(exercisesOfFriend.length).toBeGreaterThan(10)
    const list = (await (await app.request('/api/auth/invites')).json()) as { usedBy: string | null }[]
    expect(list.map((i) => i.usedBy)).toContain('amico@example.com')

    // Sign in again by code; logging out ends that session only.
    const second = (await loginWithCode('AMICO@example.com'))!
    expect((await post('/auth/logout', {}, second)).status).toBe(200)
    expect((await get('/auth/me', second)).status).toBe(401)
    expect((await get('/auth/me', token)).status).toBe(200)
  })

  test('a used invite does not work twice', async () => {
    const { code } = (await (await app.request('/api/auth/invites', { method: 'POST' })).json()) as { code: string }
    await post('/auth/signup/start', { code, email: 'primo@example.com', consent: true, adult: true })
    const { lastCode, settle } = await import('./helpers')
    await settle()
    await post('/auth/signup/verify', { email: 'primo@example.com', code: lastCode('primo@example.com').code })
    expect(await (await post('/auth/signup/start', { code, email: 'secondo@example.com', consent: true, adult: true })).json()).toEqual({
      error: 'invite_invalid',
    })
  })
})
