import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { bodyLimit } from 'hono/body-limit'
import { secureHeaders } from 'hono/secure-headers'
import { db, sqlite } from './db/client'
import { foodRoutes } from './routes/foods'
import { pushRoutes } from './routes/push'
import { planRoutes } from './routes/plans'
import { diaryRoutes, weightRoutes } from './routes/diary'
import { profileRoutes } from './routes/profile'
import { trainingRoutes } from './routes/training'
import { coachRoutes } from './routes/coach'
import { progressRoutes } from './routes/progress'
import { shoppingRoutes } from './routes/shopping'
import { videoRoutes, videoWorkerRoutes } from './routes/video'
import { MAX_VIDEO_BYTES } from './video'
import { seedExercises } from './exercise-seed'
import { lastBackup } from './backup'
import { authRoutes, publicAuthRoutes } from './routes/auth'
import { feedbackRoutes } from './routes/feedback'
import { cspReportRoute, cspReportsRoute } from './csp'
import { asUser } from './auth/user'
import { withLocale } from './i18n'
import { getUser, userForToken } from './auth/accounts'
import { users } from './db/schema'

// Keep every account's exercise catalog current (user 1 also before the owner has signed up).
for (const id of new Set([
  1,
  ...db
    .select({ id: users.id })
    .from(users)
    .all()
    .map((u) => u.id),
]))
  seedExercises(id)

// The PWA is same-origin and needs no CORS. The native app (planned, Capacitor) calls from its own
// origin: capacitor://localhost on iOS, https://localhost on Android; CORS_ORIGINS overrides the list.
// Not an access control: that is the login below.
// Empty or unset means the defaults (an empty CORS_ORIGINS= line in .env must not block the app).
export const corsOrigins = (value = process.env.CORS_ORIGINS) =>
  (value?.trim() || 'capacitor://localhost,https://localhost,http://localhost')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)

const api = new Hono()
  .use(cors({ origin: corsOrigins() }))
  // The language of the request (server/i18n.ts), before anything that writes text.
  .use((c, next) => withLocale(c.req.header('accept-language'), next))
  // The site is public: no request body bigger than 1 MB (the largest real ones, a plan or a chat
  // message, are a few kB). Two exceptions: a set's video (up to what Cloudflare lets through) and the
  // video worker's result (the angles of every rep).
  .use((c, next) => {
    const path = c.req.path
    const maxSize = path === '/api/video/analyses' ? MAX_VIDEO_BYTES + 1024 * 1024 : path.startsWith('/api/video/worker/') ? 20 * 1024 * 1024 : 1024 * 1024
    return bodyLimit({ maxSize, onError: (c) => c.json({ error: 'too_large' }, 413) })(c, next)
  })
  // Public: is it up, which version (the deploy waits for it). The last backup (file names, storage
  // errors) only for the owner, signed in.
  .get('/health', (c) => {
    const row = sqlite.query('select 1 as ok').get() as { ok: number }
    const token = c.req.header('authorization')?.match(/^Bearer (.+)$/)?.[1]
    const userId = token ? userForToken(token) : null
    const owner = userId ? !!getUser(userId)?.isAdmin : false
    return c.json({ status: 'ok', db: row.ok === 1, version: process.env.APP_VERSION ?? 'dev', ...(owner && { backup: lastBackup }) })
  })
  // Login, sign-up from an invite and first setup work without a session…
  .route('/auth', publicAuthRoutes)
  // CSP violation reports, posted by browsers without a session (see csp.ts).
  .route('/', cspReportRoute)
  // The GPU worker that analyses set videos: its own token, no user (routes/video.ts).
  .route('/video/worker', videoWorkerRoutes)
  // …everything after this needs one: "Authorization: Bearer <token>" (the app keeps it in localStorage;
  // a header and not a cookie, because the iOS app calls from another origin). The request then runs
  // as that user (see auth/user.ts).
  .use(async (c, next) => {
    const token = c.req.header('authorization')?.match(/^Bearer (.+)$/)?.[1]
    const userId = token ? userForToken(token, c.req.header('user-agent')) : null
    if (!userId) return c.json({ error: 'unauthorized' }, 401)
    return asUser(userId, next)
  })
  .route('/auth', authRoutes)
  .route('/', cspReportsRoute)
  .route('/foods', foodRoutes)
  .route('/push', pushRoutes)
  .route('/plans', planRoutes)
  .route('/diary', diaryRoutes)
  .route('/weights', weightRoutes)
  .route('/profile', profileRoutes)
  .route('/training', trainingRoutes)
  .route('/coach', coachRoutes)
  .route('/feedback', feedbackRoutes)
  .route('/progress', progressRoutes)
  .route('/shopping', shoppingRoutes)
  .route('/video', videoRoutes)

// Every response, pages included (index.ts serves them on this same app): no framing by other sites,
// HTTPS only from the first visit on (HSTS), no MIME sniffing, no referrer to other sites. The Content
// Security Policy is not set here: index.ts adds it to the pages only (see csp.ts).
export const app = new Hono().use(secureHeaders({ contentSecurityPolicy: undefined, crossOriginEmbedderPolicy: false })).route('/api', api)

// Imported by the web client for end-to-end types (Hono RPC).
export type AppType = typeof app
