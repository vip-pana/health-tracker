import { afterAll, describe, expect, test } from 'bun:test'
import { eq, ne } from 'drizzle-orm'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { aiCalls, bodyWeights, coachMessages, exercises, invites, sessions, users } from '@/server/db/schema'

// GDPR: consent at sign-up and after login, export, deletion (server/auth/privacy.ts).
const json = (path: string, body: unknown, token?: string | null) =>
  app.request(`/api${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token !== undefined && { authorization: token ? `Bearer ${token}` : '' }) },
    body: JSON.stringify(body),
  })
const get = (path: string, token: string) => app.request(`/api${path}`, { headers: { authorization: `Bearer ${token}` } })

afterAll(() => {
  db.delete(invites).run()
  for (const t of [bodyWeights, coachMessages, aiCalls, exercises]) db.delete(t).where(ne(t.userId, 1)).run()
  db.delete(users).where(ne(users.id, 1)).run()
})

async function friend(email: string) {
  const { code } = (await (await json('/auth/invites', {})).json()) as { code: string }
  const res = await json('/auth/signup', { code, email, password: 'password1', consent: true, adult: true }, null)
  const { token } = (await res.json()) as { token: string }
  const me = (await (await get('/auth/me', token)).json()) as { id: number }
  return { token, id: me.id }
}

describe('privacy', () => {
  test('no account without both boxes ticked (health data consent, 18+)', async () => {
    const { code } = (await (await json('/auth/invites', {})).json()) as { code: string }
    for (const extra of [{}, { consent: true }, { adult: true }, { consent: false, adult: true }])
      expect((await json('/auth/signup', { code, email: 'nobox@example.com', password: 'password1', ...extra }, null)).status).toBe(400)
  })

  test('a new account has consent recorded; an account without it is asked after login', async () => {
    const { token } = await friend('consenso@example.com')
    expect(await (await get('/auth/me', token)).json()).toMatchObject({ needsConsent: false })
    // The test owner was created without consent (like accounts made before it was asked).
    expect(await (await app.request('/api/auth/me')).json()).toMatchObject({ needsConsent: true })
    expect((await json('/auth/consent', { consent: true, adult: true })).status).toBe(200)
    expect(await (await app.request('/api/auth/me')).json()).toMatchObject({ needsConsent: false })
  })

  test('the export has the user’s data and no secrets', async () => {
    const { token, id } = await friend('export@example.com')
    db.insert(bodyWeights).values({ userId: id, date: '2026-11-01', weightKg: 70.5 }).run()
    const res = await get('/auth/export', token)
    expect(res.headers.get('content-disposition')).toContain('attachment')
    const body = (await res.json()) as { account: Record<string, unknown>; data: Record<string, { weightKg?: number }[]> }
    expect(body.account).toMatchObject({ email: 'export@example.com' })
    expect(JSON.stringify(body)).not.toContain('passwordHash')
    expect(JSON.stringify(body)).not.toContain('tokenHash')
    expect(body.data.body_weights?.[0]?.weightKg).toBe(70.5)
    // Only their own rows: nothing of user 1.
    expect(
      Object.values(body.data)
        .flat()
        .every((r) => !('userId' in (r as object)) || (r as { userId: number }).userId === id),
    ).toBe(true)
  })

  test('deleting the account removes every row of that user, needs the password, and leaves others alone', async () => {
    const { token, id } = await friend('elimina@example.com')
    db.insert(bodyWeights).values({ userId: id, date: '2026-11-02', weightKg: 80 }).run()
    db.insert(coachMessages).values({ userId: id, role: 'user', content: 'ciao' }).run()
    db.insert(aiCalls).values({ userId: id, kind: 'chat' }).run()
    db.insert(bodyWeights).values({ userId: 1, date: '2026-11-02', weightKg: 90 }).run()

    expect(await (await json('/auth/delete-account', { password: 'sbagliata' }, token)).json()).toEqual({ error: 'wrong_password' })
    expect(await (await json('/auth/delete-account', { password: 'password1' }, token)).json()).toEqual({ ok: true })

    expect(db.select().from(users).where(eq(users.id, id)).all()).toHaveLength(0)
    expect(db.select().from(sessions).where(eq(sessions.userId, id)).all()).toHaveLength(0)
    for (const t of [bodyWeights, coachMessages, aiCalls, exercises]) expect(db.select().from(t).where(eq(t.userId, id)).all()).toHaveLength(0)
    expect((await get('/auth/me', token)).status).toBe(401)
    // The owner's weight is still there.
    expect(db.select().from(bodyWeights).where(eq(bodyWeights.userId, 1)).all().length).toBeGreaterThan(0)
    db.delete(bodyWeights).where(eq(bodyWeights.userId, 1)).run()
  })

  test('the owner cannot delete their account from the app', async () => {
    db.update(users)
      .set({ passwordHash: await Bun.password.hash('owner-pass') })
      .where(eq(users.id, 1))
      .run()
    expect(await (await json('/auth/delete-account', { password: 'owner-pass' })).json()).toEqual({ error: 'owner_cannot_delete' })
    expect(db.select().from(users).where(eq(users.id, 1)).all()).toHaveLength(1)
  })
})
