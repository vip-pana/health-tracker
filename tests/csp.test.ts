import { describe, expect, test } from 'bun:test'
import { app } from '@/server/app'
import { cspHeaderName, cspPolicy } from '@/server/csp'

describe('Content Security Policy', () => {
  test('allows the inline theme script by its hash, and nothing inline otherwise', () => {
    const html = '<html><head><script>document.documentElement.dataset.theme = "dark"</script><script type="module" src="/assets/x.js"></script></head></html>'
    const hash = new Bun.CryptoHasher('sha256').update('document.documentElement.dataset.theme = "dark"').digest('base64')
    const policy = cspPolicy(html)
    expect(policy).toContain(`script-src 'self' 'sha256-${hash}'`)
    expect(policy).not.toContain("script-src 'self' 'unsafe-inline'")
    expect(policy).toContain("object-src 'none'")
    expect(policy).toContain("frame-ancestors 'self'")
  })

  test('blocks, unless CSP_REPORT_ONLY=1', () => {
    delete process.env.CSP_REPORT_ONLY
    expect(cspHeaderName()).toBe('Content-Security-Policy')
    process.env.CSP_REPORT_ONLY = '1'
    expect(cspHeaderName()).toBe('Content-Security-Policy-Report-Only')
    delete process.env.CSP_REPORT_ONLY
  })

  test('browsers report without a session; only the owner reads the reports', async () => {
    const report = { 'csp-report': { 'document-uri': 'https://nunmollapp.com/spesa?x=1', 'effective-directive': 'script-src-elem', 'blocked-uri': 'inline' } }
    const post = () =>
      app.request('/api/csp-report', { method: 'POST', headers: { 'content-type': 'application/csp-report', authorization: '' }, body: JSON.stringify(report) })
    expect((await post()).status).toBe(204)
    expect((await post()).status).toBe(204)
    expect((await app.request('/api/csp-reports', { headers: { authorization: '' } })).status).toBe(401)
    const body = (await (await app.request('/api/csp-reports')).json()) as { reports: { page: string; count: number }[] }
    expect(body.reports).toContainEqual(expect.objectContaining({ page: 'https://nunmollapp.com/spesa', count: 2 }))
    // Garbage is ignored.
    expect((await app.request('/api/csp-report', { method: 'POST', headers: { authorization: '' }, body: 'nope' })).status).toBe(204)
  })
})
