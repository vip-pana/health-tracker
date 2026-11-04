import { describe, expect, test } from 'bun:test'
import { app } from '@/server/app'

// Protections for running as a public site (see app.ts and routes/auth.ts).
describe('public site', () => {
  test('security headers on every response', async () => {
    const res = await app.request('/api/health')
    expect(res.headers.get('strict-transport-security')).toContain('max-age=')
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  })

  test('request bodies over 1 MB are refused', async () => {
    const res = await app.request('/api/coach/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'x'.repeat(1024 * 1024 + 10) }),
    })
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'too_large' })
  })

  test('one address guessing invite codes is stopped after 30 misses; another address is not', async () => {
    const from = (ip: string) => app.request('/api/auth/invite/not-a-code', { headers: { authorization: '', 'cf-connecting-ip': ip } })
    for (let i = 0; i < 30; i++) expect((await from('203.0.113.7')).status).toBe(200)
    expect((await from('203.0.113.7')).status).toBe(429)
    expect((await from('203.0.113.8')).status).toBe(200)
  })

  test('wrong passwords from one address across many emails are stopped too', async () => {
    const login = (email: string) =>
      app.request('/api/auth/login', {
        method: 'POST',
        headers: { authorization: '', 'cf-connecting-ip': '198.51.100.9', 'content-type': 'application/json' },
        body: JSON.stringify({ email, password: 'sbagliata' }),
      })
    for (let i = 0; i < 30; i++) expect((await login(`utente${i}@example.com`)).status).toBe(401)
    expect((await login('ancora@example.com')).status).toBe(429)
  })

  test('health is public, the backup details only for the signed-in owner', async () => {
    const anon = (await (await app.request('/api/health', { headers: { authorization: '' } })).json()) as Record<string, unknown>
    expect(Object.keys(anon).sort()).toEqual(['db', 'status', 'version'])
    const owner = (await (await app.request('/api/health')).json()) as Record<string, unknown>
    expect('backup' in owner).toBe(true)
  })
})
