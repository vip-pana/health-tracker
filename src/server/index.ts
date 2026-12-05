import { serveStatic } from 'hono/bun'
import { app } from './app'
import { startBackups } from './backup'
import { startReminders } from './reminders'
import { startFeedbackDigest } from './feedback'
import { readFileSync } from 'node:fs'
import { cspHeaderName, cspPolicy } from './csp'

const port = Number(process.env.PORT ?? 3000)

if (process.env.NODE_ENV === 'production') {
  // The iOS app loads its pages from here too: a deploy must reach it at the next launch. Hashed build
  // files never change (cache them for good); everything else, index.html first, is checked every time.
  app.use('/*', async (c, next) => {
    await next()
    if (c.req.path.startsWith('/api/')) return
    c.header('Cache-Control', c.req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache')
  })
  // Pages carry the Content Security Policy (see csp.ts), computed once from the built index.html.
  const policy = cspPolicy(readFileSync('./dist/index.html', 'utf8'))
  app.use('/*', async (c, next) => {
    await next()
    if (!c.req.path.startsWith('/api/')) c.header(cspHeaderName(), policy)
  })
  // Serve the built SPA; unknown page paths fall back to index.html for client routing.
  app.use('/*', serveStatic({ root: './dist' }))
  // A missing file (e.g. a chunk of an older build) must 404: answering with index.html makes the
  // browser try to run HTML as JavaScript.
  app.get('*', async (c, next) => (/\.[a-z0-9]+$/i.test(c.req.path) ? c.text('Not found', 404) : next()))
  app.get('*', serveStatic({ path: './dist/index.html' }))
}

if (process.env.NODE_ENV === 'production') {
  startBackups()
  startReminders()
  startFeedbackDigest()
}

export default { port, fetch: app.fetch }
console.log(`health-tracker listening on :${port}`)
