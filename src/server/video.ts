import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { timingSafeEqual } from 'node:crypto'
import { and, asc, desc, eq, gte, inArray, isNotNull, lt, or, sql } from 'drizzle-orm'
import { db } from './db/client'
import { exercises, videoAnalyses, videoFeedback } from './db/schema'
import { uid } from './auth/user'
import { videoMove, type VideoNote, type VideoResult, type VideoVerdict } from '../shared/video'

/*
  Video analysis of a set (SPEC "Analisi video della serie").
  - The phone uploads the set's video (POST /api/video/analyses): it is saved in the video folder and
    queued. Off unless VIDEO_ANALYSIS=1: the privacy notice must cover it first.
  - A GPU worker (worker/pose/, on a PC with an NVIDIA card) asks for work with its own token
    (VIDEO_WORKER_TOKEN), downloads the video, finds the reps and posts the result back. The worker
    calls out to the server: the PC never needs to be reachable.
  - The video is deleted once analysed (VIDEO_KEEP=1 keeps it, for the expert-labelled test set);
    the result (angles and timings per rep) stays, and so do the user's answers to each observation.
*/

export const videoEnabled = () => process.env.VIDEO_ANALYSIS === '1'
const keepVideos = () => process.env.VIDEO_KEEP === '1'
export const videoDir = () => process.env.VIDEO_DIR ?? `${process.env.DATA_DIR ?? './data'}/videos`

/** The public site goes through Cloudflare, which refuses request bodies over 100 MB. */
export const MAX_VIDEO_BYTES = 95 * 1024 * 1024
/** Videos per user per day: the GPU is one card shared by everyone. */
export const DAILY_VIDEOS = 20
/** A job claimed this long ago with no answer goes back in the queue (the PC was switched off). */
const CLAIM_TIMEOUT_MS = 15 * 60 * 1000

const EXT: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/3gpp': '3gp' }
export const isVideoType = (mime: string) => mime in EXT

/** The worker's token, checked in constant time. No token configured = no worker can sign in. */
export function workerAllowed(header: string | undefined) {
  const expected = process.env.VIDEO_WORKER_TOKEN
  const given = header?.match(/^Bearer (.+)$/)?.[1]
  if (!expected || !given) return false
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

const startOfToday = () => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

export type UploadError = 'exercise_not_found' | 'video_move_unknown' | 'video_daily_limit'

/** Queue a video of a set of `exerciseId`. The file is written before the row points at it. */
export async function queueVideo(input: { exerciseId: number; sessionId: number | null; file: File }): Promise<{ id: number } | { error: UploadError }> {
  const exercise = db
    .select({ name: exercises.name })
    .from(exercises)
    .where(and(eq(exercises.id, input.exerciseId), eq(exercises.userId, uid())))
    .get()
  if (!exercise) return { error: 'exercise_not_found' }
  const move = videoMove(exercise.name)
  if (!move) return { error: 'video_move_unknown' }
  const today = db
    .select({ n: sql<number>`count(*)` })
    .from(videoAnalyses)
    .where(and(eq(videoAnalyses.userId, uid()), gte(videoAnalyses.createdAt, startOfToday())))
    .get()!.n
  if (today >= DAILY_VIDEOS) return { error: 'video_daily_limit' }

  mkdirSync(videoDir(), { recursive: true })
  const name = `${uid()}-${crypto.randomUUID()}.${EXT[input.file.type]}`
  await Bun.write(join(videoDir(), name), input.file)
  const row = db
    .insert(videoAnalyses)
    .values({
      userId: uid(),
      exerciseId: input.exerciseId,
      sessionId: input.sessionId,
      move,
      file: name,
      mime: input.file.type,
      sizeBytes: input.file.size,
    })
    .returning({ id: videoAnalyses.id })
    .get()
  return { id: row.id }
}

const publicRow = (r: typeof videoAnalyses.$inferSelect, answers: { rep: number; note: VideoNote | null; verdict: VideoVerdict }[]) => ({
  id: r.id,
  exerciseId: r.exerciseId,
  sessionId: r.sessionId,
  move: r.move,
  status: r.status,
  result: r.result,
  error: r.error,
  createdAt: r.createdAt,
  finishedAt: r.finishedAt,
  // The latest answer to each observation (rep + note): a changed mind replaces the shown one.
  answers: Object.values(Object.fromEntries(answers.map((a) => [`${a.rep}:${a.note ?? ''}`, a]))),
})

export function getAnalysis(id: number) {
  const row = db
    .select()
    .from(videoAnalyses)
    .where(and(eq(videoAnalyses.id, id), eq(videoAnalyses.userId, uid())))
    .get()
  if (!row) return null
  const answers = db
    .select({ rep: videoFeedback.rep, note: videoFeedback.note, verdict: videoFeedback.verdict })
    .from(videoFeedback)
    .where(and(eq(videoFeedback.analysisId, id), eq(videoFeedback.userId, uid())))
    .orderBy(asc(videoFeedback.id))
    .all()
  return publicRow(row, answers)
}

/** The user's analyses of one session (newest first), to show them on its cards. */
export function sessionAnalyses(sessionId: number) {
  return db
    .select()
    .from(videoAnalyses)
    .where(and(eq(videoAnalyses.userId, uid()), eq(videoAnalyses.sessionId, sessionId)))
    .orderBy(desc(videoAnalyses.id))
    .all()
    .map((r) => publicRow(r, []))
}

/** The user's answer to one observation (or, with note null, to the rep count). */
export function answer(id: number, input: { rep: number; note: VideoNote | null; verdict: VideoVerdict; comment?: string | null }) {
  const row = db
    .select({ result: videoAnalyses.result })
    .from(videoAnalyses)
    .where(and(eq(videoAnalyses.id, id), eq(videoAnalyses.userId, uid()), eq(videoAnalyses.status, 'pronta')))
    .get()
  if (!row?.result) return false
  // Only observations the worker made: answers to anything else would pollute the comparison. Rep 0
  // with no note is the rep count itself ("is the number of reps right?").
  if (input.rep === 0) {
    if (input.note) return false
  } else {
    const rep = row.result.reps.find((r) => r.n === input.rep)
    if (!rep || (input.note && !rep.notes.includes(input.note))) return false
  }
  db.insert(videoFeedback)
    .values({ userId: uid(), analysisId: id, rep: input.rep, note: input.note, verdict: input.verdict, comment: input.comment ?? null })
    .run()
  return true
}

// --- The worker's side (no user: it works for everyone, authenticated by workerAllowed) ---

/** The oldest job in the queue (or one whose worker went silent), now claimed by `worker`. */
export function claimJob(worker: string) {
  const stale = new Date(Date.now() - CLAIM_TIMEOUT_MS)
  return db.transaction((tx) => {
    const job = tx
      .select({ id: videoAnalyses.id, move: videoAnalyses.move, mime: videoAnalyses.mime, sizeBytes: videoAnalyses.sizeBytes })
      .from(videoAnalyses)
      .where(
        and(
          isNotNull(videoAnalyses.file),
          or(eq(videoAnalyses.status, 'in_coda'), and(eq(videoAnalyses.status, 'in_corso'), lt(videoAnalyses.claimedAt, stale))),
        ),
      )
      .orderBy(asc(videoAnalyses.createdAt), asc(videoAnalyses.id))
      .limit(1)
      .get()
    if (!job) return null
    tx.update(videoAnalyses).set({ status: 'in_corso', worker, claimedAt: new Date(), updatedAt: new Date() }).where(eq(videoAnalyses.id, job.id)).run()
    return job
  })
}

/** The video file of a job in progress, for the worker to download. */
export function jobFile(id: number) {
  const row = db
    .select({ file: videoAnalyses.file, mime: videoAnalyses.mime })
    .from(videoAnalyses)
    .where(and(eq(videoAnalyses.id, id), eq(videoAnalyses.status, 'in_corso')))
    .get()
  return row?.file ? { path: join(videoDir(), row.file), mime: row.mime } : null
}

function dropFile(file: string | null) {
  if (file) rmSync(join(videoDir(), file), { force: true })
}

/** The worker's answer: the result, or why it could not analyse the video. */
export function finishJob(id: number, outcome: { result: VideoResult } | { error: string }) {
  const row = db
    .select({ file: videoAnalyses.file })
    .from(videoAnalyses)
    .where(and(eq(videoAnalyses.id, id), eq(videoAnalyses.status, 'in_corso')))
    .get()
  if (!row) return false
  const keep = keepVideos() && 'result' in outcome
  db.update(videoAnalyses)
    .set({
      status: 'result' in outcome ? 'pronta' : 'errore',
      result: 'result' in outcome ? outcome.result : null,
      error: 'error' in outcome ? outcome.error.slice(0, 500) : null,
      file: keep ? row.file : null,
      finishedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(videoAnalyses.id, id))
    .run()
  if (!keep) dropFile(row.file)
  return true
}

/** Account deletion: the rows go with the user's other tables (auth/privacy.ts), the files go here. */
export function deleteUserVideos(userId: number) {
  const rows = db
    .select({ file: videoAnalyses.file })
    .from(videoAnalyses)
    .where(and(eq(videoAnalyses.userId, userId), isNotNull(videoAnalyses.file)))
    .all()
  for (const r of rows) dropFile(r.file)
}

/** Jobs waiting, for the worker's status line. */
export const queueLength = () =>
  db
    .select({ n: sql<number>`count(*)` })
    .from(videoAnalyses)
    .where(inArray(videoAnalyses.status, ['in_coda', 'in_corso']))
    .get()!.n
