import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { sqlite } from './db/client'
import { foodRoutes } from './routes/foods'
import { pushRoutes } from './routes/push'
import { planRoutes } from './routes/plans'
import { diaryRoutes, weightRoutes } from './routes/diary'
import { profileRoutes } from './routes/profile'
import { trainingRoutes } from './routes/training'
import { coachRoutes } from './routes/coach'
import { progressRoutes } from './routes/progress'
import { seedExercises } from './exercise-seed'
import { lastBackup } from './backup'

seedExercises()

// The PWA is same-origin and needs no CORS. The native app (planned, Capacitor) calls from its own
// origin: capacitor://localhost on iOS, https://localhost on Android; CORS_ORIGINS overrides the list.
// Not an access control: today that is the tailnet (login is planned).
// Empty or unset means the defaults (an empty CORS_ORIGINS= line in .env must not block the app).
export const corsOrigins = (value = process.env.CORS_ORIGINS) =>
  (value?.trim() || 'capacitor://localhost,https://localhost,http://localhost')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)

const api = new Hono()
  .use(cors({ origin: corsOrigins() }))
  .get('/health', (c) => {
    const row = sqlite.query('select 1 as ok').get() as { ok: number }
    return c.json({ status: 'ok', db: row.ok === 1, version: process.env.APP_VERSION ?? 'dev', backup: lastBackup })
  })
  .route('/foods', foodRoutes)
  .route('/push', pushRoutes)
  .route('/plans', planRoutes)
  .route('/diary', diaryRoutes)
  .route('/weights', weightRoutes)
  .route('/profile', profileRoutes)
  .route('/training', trainingRoutes)
  .route('/coach', coachRoutes)
  .route('/progress', progressRoutes)

export const app = new Hono().route('/api', api)

// Imported by the web client for end-to-end types (Hono RPC).
export type AppType = typeof app
