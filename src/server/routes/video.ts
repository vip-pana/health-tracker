import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { VIDEO_NOTES, VIDEO_VERDICTS } from '../../shared/video'
import {
  MAX_VIDEO_BYTES,
  answer,
  claimJob,
  finishJob,
  getAnalysis,
  isVideoType,
  jobFile,
  queueLength,
  queueVideo,
  sessionAnalyses,
  videoEnabled,
  workerAllowed,
} from '../video'

const idParam = z.object({ id: z.coerce.number().int().positive() })

// The signed-in user's side: upload a set's video, follow its analysis, answer its observations.
export const videoRoutes = new Hono()
  .get('/status', (c) => c.json({ enabled: videoEnabled(), maxBytes: MAX_VIDEO_BYTES }))
  .post(
    '/analyses',
    zValidator(
      'form',
      z.object({
        video: z.instanceof(File),
        exerciseId: z.coerce.number().int().positive(),
        sessionId: z.coerce.number().int().positive().optional(),
      }),
    ),
    async (c) => {
      if (!videoEnabled()) return c.json({ error: 'video_disabled' }, 404)
      const { video, exerciseId, sessionId } = c.req.valid('form')
      if (video.size > MAX_VIDEO_BYTES) return c.json({ error: 'video_too_large' }, 413)
      if (!isVideoType(video.type)) return c.json({ error: 'video_unsupported' }, 415)
      const r = await queueVideo({ exerciseId, sessionId: sessionId ?? null, file: video })
      if ('error' in r) return c.json({ error: r.error }, r.error === 'video_daily_limit' ? 429 : 400)
      return c.json(getAnalysis(r.id)!, 201)
    },
  )
  .get('/analyses/:id', zValidator('param', idParam), (c) => {
    const row = getAnalysis(c.req.valid('param').id)
    return row ? c.json(row, 200) : c.json({ error: 'not_found' }, 404)
  })
  .get('/sessions/:id', zValidator('param', idParam), (c) => c.json(sessionAnalyses(c.req.valid('param').id)))
  .post(
    '/analyses/:id/answers',
    zValidator('param', idParam),
    zValidator(
      'json',
      z.object({
        rep: z.number().int().min(0),
        note: z.enum(VIDEO_NOTES).nullable(),
        verdict: z.enum(VIDEO_VERDICTS),
        comment: z.string().trim().max(500).nullish(),
      }),
    ),
    (c) => (answer(c.req.valid('param').id, c.req.valid('json')) ? c.json({ ok: true }, 201) : c.json({ error: 'not_found' }, 404)),
  )

const num = z.number().finite()
const resultInput = z.object({
  reps: z
    .array(
      z.object({
        n: z.number().int().positive(),
        startS: num.min(0),
        bottomS: num.min(0),
        endS: num.min(0),
        downS: num.min(0),
        upS: num.min(0),
        metrics: z.record(z.string().max(40), num),
        notes: z.array(z.enum(VIDEO_NOTES)).max(VIDEO_NOTES.length),
      }),
    )
    .max(200),
  view: z.enum(['lato', 'fronte', 'obliqua']).nullable(),
  fps: num.positive(),
  frames: z.number().int().min(0),
  lowConfidenceFrames: z.number().int().min(0),
  model: z.string().max(100),
})

// The GPU worker's side (worker/pose/): no user session, its own token (VIDEO_WORKER_TOKEN). Mounted in
// app.ts before the user sign-in check.
export const videoWorkerRoutes = new Hono()
  .use(async (c, next) => (workerAllowed(c.req.header('authorization')) ? next() : c.json({ error: 'unauthorized' }, 401)))
  .post('/claim', zValidator('json', z.object({ worker: z.string().trim().min(1).max(60) })), (c) => {
    const job = claimJob(c.req.valid('json').worker)
    return c.json({ job, queue: queueLength() })
  })
  .get('/jobs/:id/video', zValidator('param', idParam), (c) => {
    const f = jobFile(c.req.valid('param').id)
    if (!f) return c.json({ error: 'not_found' }, 404)
    return new Response(Bun.file(f.path), { headers: { 'content-type': f.mime } })
  })
  .post(
    '/jobs/:id/result',
    zValidator('param', idParam),
    zValidator('json', z.union([z.object({ result: resultInput }), z.object({ error: z.string().min(1).max(2000) })])),
    (c) => (finishJob(c.req.valid('param').id, c.req.valid('json')) ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404)),
  )
