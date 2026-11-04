import { Hono } from 'hono'
import { getUser } from './auth/accounts'
import { uid } from './auth/user'

/*
  Content Security Policy for the pages: the browser runs only scripts, styles, fonts, images and
  connections from this site. Should someone ever manage to inject code into a page (XSS), it would not
  run, and so could not read the session token in localStorage.
  - The only inline script is the theme one in index.html: allowed by its SHA-256, computed at startup
    from the built page, so it stays right when the script changes.
  - Styles allow 'unsafe-inline' (style attributes); scripts never do.
  - Starts in report-only mode: violations are only reported (to /api/csp-report, visible to the owner
    at /api/csp-reports and in the logs). CSP_ENFORCE=1 in .env makes it block, with no new release.
*/
export function cspPolicy(indexHtml: string) {
  const inline = [...indexHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    (m) => `'sha256-${new Bun.CryptoHasher('sha256').update(m[1]!).digest('base64')}'`,
  )
  return [
    "default-src 'self'",
    `script-src 'self' ${inline.join(' ')}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    'report-uri /api/csp-report',
  ].join('; ')
}

export const cspHeaderName = () => (process.env.CSP_ENFORCE === '1' ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only')

// The last violations, deduplicated (in memory: a restart clears them).
type Report = { directive: string; blocked: string; page: string; count: number; last: string }
const reports = new Map<string, Report>()
const MAX = 100

// Browsers send either {"csp-report": {...}} (report-uri) or a list of {type, body} (Reporting API).
function readReport(body: unknown): Omit<Report, 'count' | 'last'> | null {
  const r =
    (body as { 'csp-report'?: Record<string, string> })?.['csp-report'] ?? (Array.isArray(body) ? (body[0] as { body?: Record<string, string> })?.body : null)
  if (!r) return null
  const directive = String(r['effective-directive'] ?? r['violated-directive'] ?? r.effectiveDirective ?? '').slice(0, 100)
  const blocked = String(r['blocked-uri'] ?? r.blockedURL ?? '').slice(0, 300)
  const page = String(r['document-uri'] ?? r.documentURL ?? '')
    .replace(/[?#].*$/, '')
    .slice(0, 300)
  return directive ? { directive, blocked, page } : null
}

// Public: browsers post here without a session.
export const cspReportRoute = new Hono().post('/csp-report', async (c) => {
  const report = readReport(await c.req.json().catch(() => null))
  if (!report) return c.body(null, 204)
  const key = `${report.directive}|${report.blocked}|${report.page}`
  const known = reports.get(key)
  if (!known && reports.size >= MAX) return c.body(null, 204)
  reports.set(key, { ...report, count: (known?.count ?? 0) + 1, last: new Date().toISOString() })
  if (!known) console.warn('csp violation', report)
  return c.body(null, 204)
})

// The owner's view of what the policy would block (or blocks).
export const cspReportsRoute = new Hono().get('/csp-reports', (c) => {
  if (!getUser(uid())?.isAdmin) return c.json({ error: 'forbidden' }, 403)
  return c.json({ mode: cspHeaderName(), reports: [...reports.values()].sort((a, b) => b.last.localeCompare(a.last)) })
})
