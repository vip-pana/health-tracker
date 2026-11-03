import { describe, expect, test } from 'bun:test'
import { app, corsOrigins } from '@/server/app'

describe('CORS for the native app', () => {
  test('the Capacitor origins may call the API, other origins get no CORS headers', async () => {
    const from = (origin: string) => app.request('/api/health', { headers: { origin } })
    expect((await from('capacitor://localhost')).headers.get('access-control-allow-origin')).toBe('capacitor://localhost')
    expect((await from('https://localhost')).headers.get('access-control-allow-origin')).toBe('https://localhost')
    expect((await from('https://evil.example')).headers.get('access-control-allow-origin')).toBeNull()
  })

  test('an empty or unset CORS_ORIGINS means the Capacitor defaults; a list overrides them', () => {
    const defaults = ['capacitor://localhost', 'https://localhost', 'http://localhost']
    expect(corsOrigins(undefined)).toEqual(defaults)
    expect(corsOrigins('')).toEqual(defaults)
    expect(corsOrigins('  ')).toEqual(defaults)
    expect(corsOrigins('capacitor://localhost, https://x.example')).toEqual(['capacitor://localhost', 'https://x.example'])
  })

  test('preflight for a JSON POST is answered', async () => {
    const res = await app.request('/api/coach/chat', {
      method: 'OPTIONS',
      headers: { origin: 'capacitor://localhost', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' },
    })
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-methods')).toContain('POST')
  })
})
