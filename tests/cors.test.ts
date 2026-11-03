import { describe, expect, test } from 'bun:test'
import { app } from '@/server/app'

describe('CORS for the native app', () => {
  test('the Capacitor origins may call the API, other origins get no CORS headers', async () => {
    const from = (origin: string) => app.request('/api/health', { headers: { origin } })
    expect((await from('capacitor://localhost')).headers.get('access-control-allow-origin')).toBe('capacitor://localhost')
    expect((await from('https://localhost')).headers.get('access-control-allow-origin')).toBe('https://localhost')
    expect((await from('https://evil.example')).headers.get('access-control-allow-origin')).toBeNull()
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
