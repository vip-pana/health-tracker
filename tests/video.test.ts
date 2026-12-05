import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { exercises, videoAnalyses, videoFeedback } from '@/server/db/schema'
import { videoMove, type VideoResult } from '@/shared/video'
import { signUpFriend } from './helpers'

const dir = mkdtempSync(join(tmpdir(), 'ht-video-'))
const WORKER = 'worker-secret-token'

beforeAll(() => {
  process.env.VIDEO_DIR = dir
  process.env.VIDEO_WORKER_TOKEN = WORKER
})
beforeEach(() => {
  process.env.VIDEO_ANALYSIS = '1'
  delete process.env.VIDEO_KEEP
  db.delete(videoFeedback).run()
  db.delete(videoAnalyses).run()
  for (const f of readdirSync(dir)) rmSync(join(dir, f))
})
afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
  delete process.env.VIDEO_ANALYSIS
  delete process.env.VIDEO_DIR
  delete process.env.VIDEO_WORKER_TOKEN
})

const exId = (name: string, userId = 1) =>
  db
    .select()
    .from(exercises)
    .where(eq(exercises.name, name))
    .all()
    .find((e) => e.userId === userId)!.id

const upload = (exerciseId: number, opts: { type?: string; bytes?: number; token?: string } = {}) => {
  const form = new FormData()
  form.append('video', new File([new Uint8Array(opts.bytes ?? 1000)], opts.type === 'image/png' ? 'foto.png' : 'serie.mp4', { type: opts.type ?? 'video/mp4' }))
  form.append('exerciseId', String(exerciseId))
  return app.request('/api/video/analyses', { method: 'POST', body: form, headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {} })
}

const worker = (method: string, path: string, body?: unknown, token = WORKER) =>
  app.request(`/api/video/worker${path}`, {
    method,
    headers: { authorization: token ? `Bearer ${token}` : '', ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })

const result: VideoResult = {
  reps: [
    { n: 1, startS: 0.5, bottomS: 1.6, endS: 2.4, downS: 1.1, upS: 0.8, metrics: { kneeMinDeg: 82 }, notes: [] },
    { n: 2, startS: 2.6, bottomS: 3.3, endS: 4.4, downS: 0.7, upS: 1.1, metrics: { kneeMinDeg: 118 }, notes: ['poco_profondo', 'discesa_veloce'] },
  ],
  view: 'lato',
  fps: 60,
  frames: 300,
  lowConfidenceFrames: 4,
  model: 'rtmpose-x/test',
}

describe('which exercises the analysis knows', () => {
  test('pilot movements by name, look-alikes left out', () => {
    expect(videoMove('Squat a corpo libero')).toBe('squat')
    expect(videoMove('Squat con bilanciere')).toBe('squat')
    expect(videoMove('Affondi indietro')).toBe('affondo_indietro')
    expect(videoMove('Ponte glutei')).toBe('glute_bridge')
    expect(videoMove('Glute bridge')).toBe('glute_bridge')
    expect(videoMove('Piegamenti')).toBe('flessioni')
    expect(videoMove('Flessioni')).toBe('flessioni')
    for (const other of ['Squat bulgaro', 'Hack squat', 'Pike push-up', 'Affondi con manubri', 'Hip thrust', 'Pushdown ai cavi', 'Panca piana'])
      expect(videoMove(other)).toBeNull()
  })
})

describe('video analysis', () => {
  test('off by default: no upload', async () => {
    delete process.env.VIDEO_ANALYSIS
    expect(((await (await app.request('/api/video/status')).json()) as { enabled: boolean }).enabled).toBe(false)
    expect((await upload(exId('Squat a corpo libero'))).status).toBe(404)
    expect(readdirSync(dir)).toHaveLength(0)
  })

  test('upload → worker claims → result → the user sees it and answers; the video is deleted', async () => {
    const res = await upload(exId('Squat a corpo libero'))
    expect(res.status).toBe(201)
    const queued = (await res.json()) as { id: number; status: string; move: string }
    expect(queued).toMatchObject({ status: 'in_coda', move: 'squat' })
    expect(readdirSync(dir)).toHaveLength(1)

    const claim = (await (await worker('POST', '/claim', { worker: 'pc-andrea' })).json()) as { job: { id: number; move: string } | null }
    expect(claim.job).toMatchObject({ id: queued.id, move: 'squat' })
    // Claimed: nobody else gets it.
    expect(((await (await worker('POST', '/claim', { worker: 'pc-pana' })).json()) as { job: unknown }).job).toBeNull()

    const video = await worker('GET', `/jobs/${queued.id}/video`)
    expect(video.status).toBe(200)
    expect(video.headers.get('content-type')).toBe('video/mp4')
    expect((await video.arrayBuffer()).byteLength).toBe(1000)

    expect((await worker('POST', `/jobs/${queued.id}/result`, { result })).status).toBe(200)
    expect(readdirSync(dir)).toHaveLength(0)

    const done = (await (await app.request(`/api/video/analyses/${queued.id}`)).json()) as { status: string; result: VideoResult }
    expect(done.status).toBe('pronta')
    expect(done.result.reps).toHaveLength(2)

    const say = (body: unknown) =>
      app.request(`/api/video/analyses/${queued.id}/answers`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    expect((await say({ rep: 2, note: 'poco_profondo', verdict: 'giusta' })).status).toBe(201)
    expect((await say({ rep: 2, note: 'discesa_veloce', verdict: 'sbagliata', comment: 'era lenta' })).status).toBe(201)
    // A changed mind: both rows stay, the latest is shown.
    expect((await say({ rep: 2, note: 'discesa_veloce', verdict: 'giusta' })).status).toBe(201)
    // Not an observation the worker made.
    expect((await say({ rep: 1, note: 'busto_inclinato', verdict: 'giusta' })).status).toBe(404)
    expect((await say({ rep: 9, note: null, verdict: 'giusta' })).status).toBe(404)
    // Rep 0 = the count of reps.
    expect((await say({ rep: 0, note: null, verdict: 'sbagliata' })).status).toBe(201)
    expect((await say({ rep: 0, note: 'poco_profondo', verdict: 'giusta' })).status).toBe(404)
    expect(db.select().from(videoFeedback).all()).toHaveLength(4)
    const shown = (await (await app.request(`/api/video/analyses/${queued.id}`)).json()) as { answers: { note: string; verdict: string }[] }
    expect(shown.answers).toHaveLength(3)
    expect(shown.answers.find((a) => a.note === 'discesa_veloce')!.verdict).toBe('giusta')
  })

  test('VIDEO_KEEP keeps the file after a result; an error always drops it', async () => {
    process.env.VIDEO_KEEP = '1'
    const a = (await (await upload(exId('Ponte glutei'))).json()) as { id: number }
    const b = (await (await upload(exId('Piegamenti'))).json()) as { id: number }
    await worker('POST', '/claim', { worker: 'pc' })
    await worker('POST', '/claim', { worker: 'pc' })
    await worker('POST', `/jobs/${a.id}/result`, { result })
    await worker('POST', `/jobs/${b.id}/result`, { error: 'no person in the video' })
    expect(readdirSync(dir)).toHaveLength(1)
    const failed = (await (await app.request(`/api/video/analyses/${b.id}`)).json()) as { status: string; error: string }
    expect(failed).toMatchObject({ status: 'errore', error: 'no person in the video' })
  })

  test('refuses exercises it does not know, files that are not video, a bad worker token', async () => {
    expect((await upload(exId('Hip thrust'))).status).toBe(400)
    expect((await upload(exId('Squat a corpo libero'), { type: 'image/png' })).status).toBe(415)
    expect((await worker('POST', '/claim', { worker: 'x' }, 'wrong')).status).toBe(401)
    expect((await worker('POST', '/claim', { worker: 'x' }, '')).status).toBe(401)
    // A user session is not a worker token.
    expect((await worker('POST', '/claim', { worker: 'x' }, 'test-owner-token')).status).toBe(401)
  })

  test("another user's analysis looks missing, and deleting the account deletes its videos", async () => {
    const friend = await signUpFriend('video-friend@test.local')
    const mine = (await (await upload(exId('Squat a corpo libero'))).json()) as { id: number }
    const theirs = await upload(exId('Squat a corpo libero', friend.id), { token: friend.token })
    expect(theirs.status).toBe(201)
    const as2 = { authorization: `Bearer ${friend.token}` }
    expect((await app.request(`/api/video/analyses/${mine.id}`, { headers: as2 })).status).toBe(404)
    // Their own exercise id is needed: mine is "not found" for them.
    expect((await upload(exId('Squat a corpo libero'), { token: friend.token })).status).toBe(400)
    expect(readdirSync(dir)).toHaveLength(2)

    const { deleteAccount } = await import('@/server/auth/privacy')
    expect(deleteAccount(friend.id)).toBe('ok')
    expect(readdirSync(dir)).toHaveLength(1)
    expect(existsSync(dir)).toBe(true)
  })
})
