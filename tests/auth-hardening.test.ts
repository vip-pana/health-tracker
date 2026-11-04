import { afterAll, describe, expect, test } from 'bun:test'
import { ne } from 'drizzle-orm'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { exercises, invites, sessions, users } from '@/server/db/schema'

// Requests "from the internet" carry CF-Connecting-IP (Cloudflare sets it); without it they come from the tailnet.
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(`/api${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: '', ...headers }, body: JSON.stringify(body) })

afterAll(() => {
  db.delete(invites).run()
  db.delete(exercises).where(ne(exercises.userId, 1)).run()
  db.delete(users).where(ne(users.id, 1)).run()
})

async function friend(email: string, password: string) {
  const { code } = (await (await app.request('/api/auth/invites', { method: 'POST' })).json()) as { code: string }
  const { token } = (await (await post('/auth/signup', { code, email, password, consent: true, adult: true })).json()) as { token: string }
  return token
}

describe('auth hardening', () => {
  test('the first-account setup is refused from the internet even if it were open', async () => {
    const res = await post('/auth/setup', { email: 'x@example.com', password: 'password1', consent: true, adult: true }, { 'cf-connecting-ip': '192.0.2.1' })
    expect(await res.json()).toEqual({ error: 'setup_tailnet_only' })
  })

  test('someone guessing your password from one address does not lock you out elsewhere', async () => {
    await friend('vittima@example.com', 'password-giusta')
    const from = (ip: string, password: string) => post('/auth/login', { email: 'vittima@example.com', password }, { 'cf-connecting-ip': ip })
    for (let i = 0; i < 10; i++) expect((await from('192.0.2.50', 'sbagliata')).status).toBe(401)
    expect((await from('192.0.2.50', 'password-giusta')).status).toBe(429)
    expect((await from('192.0.2.51', 'password-giusta')).status).toBe(200)
  })

  test('a burst of parallel logins is not checked all at once: the extra ones get 429, none crash', async () => {
    const all = await Promise.all(
      Array.from({ length: 12 }, (_, i) => post('/auth/login', { email: `burst${i}@example.com`, password: 'x' }, { 'cf-connecting-ip': `198.18.0.${i}` })),
    )
    const codes = all.map((r) => r.status)
    expect(codes.every((s) => s === 401 || s === 429)).toBe(true)
    expect(codes).toContain(429)
  })

  test('change password: the old one stops working and other devices are signed out', async () => {
    const first = await friend('cambio@example.com', 'vecchia-password')
    const login = async (password: string) => (await post('/auth/login', { email: 'cambio@example.com', password })).json() as Promise<{ token?: string }>
    const second = (await login('vecchia-password')).token!
    const auth = (t: string) => ({ authorization: `Bearer ${t}` })

    expect(await (await post('/auth/password', { current: 'sbagliata', next: 'nuova-password' }, auth(first))).json()).toEqual({ error: 'wrong_password' })
    expect((await post('/auth/password', { current: 'vecchia-password', next: 'nuova-password' }, auth(first))).status).toBe(200)
    // This device stays in, the other one is out; only the new password works.
    expect((await app.request('/api/auth/me', { headers: auth(first) })).status).toBe(200)
    expect((await app.request('/api/auth/me', { headers: auth(second) })).status).toBe(401)
    expect((await login('vecchia-password')).token).toBeUndefined()
    const third = (await login('nuova-password')).token!

    // "Esci da tutti gli altri dispositivi".
    expect(await (await post('/auth/logout-others', {}, auth(third))).json()).toEqual({ ended: 1 })
    expect((await app.request('/api/auth/me', { headers: auth(first) })).status).toBe(401)
    expect((await app.request('/api/auth/me', { headers: auth(third) })).status).toBe(200)
    expect(db.select().from(sessions).all().length).toBeGreaterThan(0)
  })
})
