import { useSyncExternalStore } from 'react'
import { api, OfflineError, type SuccessBody } from './api'
import { queryClient as qc } from './query'
import { saveCache } from './persist'
import { buildSessionView } from '@/shared/session-view'
import { mondayOf, weekdayOf } from '@/shared/nutrition'
import { equipmentAt, inLevel, progression, type Level } from '@/shared/training'
import { routinesFor } from '@/shared/routines'
import type { Exercise, FinishInput, OfflinePack, SessionItem, SessionView, SetInput, StartInput, TrainingToday } from './training'

/*
  Training with no connection (gyms often have none). Every change to a session is made here first,
  on the cached session (and Oggi), and queued in `ht.outbox`; the queue is sent in order as soon as
  the server answers, and retried until it does. So logging a set never waits for the network.

  - A session started offline gets a temporary negative id (sets too); once the server has made it,
    `ids` maps it to the real one and the session page moves to the real address.
  - Sessions and sets carry a client id: sent twice (an answer lost on a weak connection), the server
    returns the first one instead of making a second.
  - Times are the phone's (when "Inizia", a set or "Termina" was tapped), not the time they arrive.
  - The queue knows its account and waits for it: another account signed in on the phone sends nothing.
  - Building a session offline needs the offline pack (GET /training/offline, kept by lib/persist.ts):
    catalog, active program, equipment by place, last time of every exercise.
*/

type Ids = { sessionId: number }
export type Op =
  | (Ids & { kind: 'create'; json: StartInput })
  | (Ids & { kind: 'begin'; at: number })
  | (Ids & { kind: 'routine'; part: 'warmup' | 'cooldown'; done: boolean })
  | (Ids & { kind: 'swap'; plannedExerciseId: number; exerciseId: number | null })
  | (Ids & { kind: 'skip'; plannedExerciseId: number; skipped: boolean })
  | (Ids & { kind: 'addSet'; setId: number; json: SetInput })
  | (Ids & { kind: 'deleteSet'; setId: number })
  | (Ids & { kind: 'finish'; json: FinishInput })
  | (Ids & { kind: 'deleteSession' })

type Queued = Op & { seq: number; owner: number | null }
type Outbox = { ops: Queued[]; ids: Record<string, number>; seq: number }

const KEY = 'ht.outbox'
const TIMEOUT_MS = 15_000

function load(): Outbox {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Outbox | null
    if (saved?.ops) return saved
  } catch {
    // Unreadable: nothing queued.
  }
  return { ops: [], ids: {}, seq: 0 }
}

const box = load()
let sending: number | null = null
let snapshot = { pending: box.ops.length, sending: false }
const listeners = new Set<() => void>()

function changed() {
  // Old temporary ids are not needed for long: keep the latest few hundred.
  const ids = Object.entries(box.ids)
  if (ids.length > 300) box.ids = Object.fromEntries(ids.slice(-300))
  try {
    localStorage.setItem(KEY, JSON.stringify(box))
  } catch {
    // Storage unavailable: the queue lives in memory until the page closes.
  }
  snapshot = { pending: box.ops.length, sending: sending !== null }
  for (const l of listeners) l()
}

/** What is still to send: `pending` changes, `sending` while one is on its way. */
export const useOutbox = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => snapshot,
  )

/** The server's id for a temporary one (the same id when there is none yet). */
export const realId = (id: number) => (id < 0 ? (box.ids[id] ?? id) : id)
/** realId as a hook: re-renders when the session reaches the server. */
export function useRealId(id: number) {
  useOutbox()
  return realId(id)
}
export const pendingFor = (sessionId: number) => box.ops.some((o) => realId(o.sessionId) === realId(sessionId))
export const anyPending = () => box.ops.length > 0

const me = () => qc.getQueryData<{ id: number }>(['auth', 'me'])?.id ?? null

let tempSeq = 0
export const tempId = () => -(Date.now() * 100 + (tempSeq++ % 100))

export function clientId() {
  // randomUUID exists only on https; the dev app on the local network is plain http.
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
}

// ---- the cached data the changes apply to

const sessionKey = (id: number) => ['training', 'session', id] as const
const pack = () => qc.getQueryData<OfflinePack>(['training', 'offline'])
const iso = (ms: number) => new Date(ms).toISOString()

// Every cached copy of a session: under its temporary id and under the real one.
function sessionIds(id: number) {
  const real = realId(id)
  return [...new Set([id, real, ...Object.entries(box.ids).flatMap(([temp, r]) => (r === real ? [Number(temp)] : []))])]
}
const sameSession = (a: number, b: number) => realId(a) === realId(b)

function cachedView(id: number) {
  for (const k of sessionIds(id)) {
    const v = qc.getQueryData<SessionView>(sessionKey(k))
    if (v) return v
  }
  return undefined
}

function editViews(id: number, fn: (v: SessionView) => SessionView) {
  for (const k of sessionIds(id)) {
    const v = qc.getQueryData<SessionView>(sessionKey(k))
    if (v) qc.setQueryData(sessionKey(k), fn(v))
  }
}

type TodaySession = TrainingToday['sessions'][number]

function editToday(fn: (d: TrainingToday, date: string) => TrainingToday) {
  for (const [key, d] of qc.getQueriesData<TrainingToday>({ queryKey: ['training', 'today'] })) if (d) qc.setQueryData(key, fn(d, String(key[2])))
}

// Oggi's row for a session (setCount = every set, as GET /training/today counts them).
const todayRow = (v: SessionView): TodaySession => ({ ...v.session, setCount: v.items.reduce((n, i) => n + i.sets.length, 0) })
const sessionKm = (v: SessionView) => Math.round(v.items.reduce((n, i) => n + i.sets.reduce((m, x) => m + (x.distanceKm ?? 0), 0), 0) * 10) / 10
const strengthSets = (v: SessionView) => v.items.reduce((n, i) => n + (i.exercise.kind === 'cardio' ? 0 : i.sets.length), 0)

// Oggi after a change to a started session: its row in "In corso", and the week strip once it is finished.
function syncToday(v: SessionView) {
  editToday((d, date) => {
    if (date !== v.session.date || !v.session.startedAt) return d
    const row = todayRow(v)
    const sessions = d.sessions.some((s) => sameSession(s.id, row.id)) ? d.sessions.map((s) => (sameSession(s.id, row.id) ? row : s)) : [...d.sessions, row]
    const s = v.session
    const weekRow = {
      id: s.id,
      date: s.date,
      programDayId: s.programDayId,
      label: s.label,
      activity: s.activity,
      durationMin: s.durationMin,
      rpe: s.rpe,
      kcalEst: s.kcalEst,
      km: sessionKm(v),
      setCount: strengthSets(v),
    }
    const week = s.finishedAt ? [...d.week.filter((w) => !sameSession(w.id, s.id)), weekRow] : d.week
    return { ...d, sessions, week }
  })
}

function catalogFor(view?: SessionView): Exercise[] {
  const all = new Map<number, Exercise>()
  for (const e of pack()?.exercises ?? []) all.set(e.id, e)
  for (const e of qc.getQueryData<Exercise[]>(['training', 'exercises']) ?? []) all.set(e.id, e)
  for (const i of view?.items ?? []) all.set(i.exercise.id, i.exercise)
  return [...all.values()]
}

function availableAt(place: SessionView['session']['place']) {
  if (!place) return null
  const byPlace =
    pack()?.equipmentByPlace ??
    qc.getQueryData<{ profile: { equipmentByPlace: OfflinePack['equipmentByPlace'] } | null }>(['profile'])?.profile?.equipmentByPlace
  // Unknown equipment: every exercise counts as doable rather than every one missing.
  return byPlace ? equipmentAt(place, byPlace) : null
}

// Last time of an exercise: from the session (worked out by the server) or from the pack.
function lastOf(exerciseId: number, view?: SessionView): SessionItem['last'] {
  const shown = view?.items.find((i) => i.exercise.id === exerciseId && i.last)
  if (shown) return shown.last
  const last = pack()?.last[String(exerciseId)]
  return last && !last.sets.some((s) => view && sameSession(s.sessionId, view.session.id)) ? last : null
}

const unavailable = () => new OfflineError()

// The whole view again from its session and sets (after a swap): same rules as the server.
function rebuild(v: SessionView, session: SessionView['session']): SessionView {
  const catalog = catalogFor(v)
  // The program's targets (older caches have only today's), today's changes come from the session.
  const planned = v.items.flatMap((i) => {
    const plan = i.planned ?? i.target
    return plan ? [plan] : []
  })
  if (planned.some((p) => !catalog.some((e) => e.id === p.exerciseId))) throw unavailable()
  return buildSessionView({
    session,
    sets: v.items.flatMap((i) => i.sets),
    catalog,
    available: availableAt(session.place),
    planned,
    lastOf: (id) => lastOf(id, v),
    weekKm: v.cardio.lastWeekKm,
  })
}

// Warm-up and cool-down follow the exercises; an off-plan card with no sets left goes, as on the server.
function tidy(v: SessionView): SessionView {
  const items = v.items.filter((i) => i.target || i.sets.length)
  const routines =
    v.session.programDayId != null
      ? routinesFor(
          items.filter((i) => !i.missing).map((i) => i.exercise),
          v.session.level as Level,
        )
      : null
  return { ...v, items, routines }
}

function createView(id: number, json: StartInput): SessionView {
  const p = pack()
  if (!p) throw unavailable()
  const day = p.program?.days.find((d) => d.id === json.programDayId)
  if (!day) throw unavailable()
  const level = (json.level ?? 2) as Level
  const at = iso(Date.now())
  const session: SessionView['session'] = {
    id,
    userId: me() ?? 0,
    date: json.date,
    programDayId: day.id,
    label: day.name,
    activity: null,
    level,
    place: json.place ?? null,
    swaps: {},
    targets: {},
    skipped: [],
    durationMin: null,
    rpe: null,
    notes: null,
    warmupDone: false,
    cooldownDone: false,
    kcalEst: null,
    // A program day opens as a preview: "Inizia" starts its clock.
    startedAt: null,
    finishedAt: null,
    clientId: json.clientId ?? null,
    createdAt: at,
    updatedAt: at,
  }
  return buildSessionView({
    session,
    sets: [],
    catalog: catalogFor(),
    available: availableAt(session.place),
    planned: day.exercises.filter((e) => inLevel(e, level)),
    lastOf: (x) => lastOf(x),
    weekKm: p.weekKm,
  })
}

function addSet(v: SessionView, op: Extract<Op, { kind: 'addSet' }>): SessionView {
  const { json } = op
  if (json.clientId && v.items.some((i) => i.sets.some((s) => s.clientId === json.clientId))) return v
  const at = iso(json.at ?? Date.now())
  const set: SessionItem['sets'][number] = {
    id: op.setId,
    userId: v.session.userId,
    sessionId: v.session.id,
    exerciseId: json.exerciseId,
    reps: json.reps ?? null,
    loadKg: json.loadKg ?? null,
    durationMin: json.durationMin ?? null,
    distanceKm: json.distanceKm ?? null,
    avgHr: json.avgHr ?? null,
    plannedExerciseId: json.plannedExerciseId ?? null,
    clientId: json.clientId ?? null,
    createdAt: at,
  }
  const slot = json.plannedExerciseId ?? 0
  const mine = (i: SessionItem) => (slot > 0 ? i.target?.exerciseId === slot : !i.target && i.exercise.id === json.exerciseId)
  let items = v.items.map((i) => (mine(i) ? { ...i, sets: [...i.sets, set] } : i))
  if (!v.items.some(mine)) {
    // A new off-plan exercise: its card, with last time and the suggestion.
    const exercise = catalogFor(v).find((e) => e.id === json.exerciseId)
    if (!exercise) throw unavailable()
    const last = lastOf(exercise.id, v)
    const none = { sets: null, repsMin: null, repsMax: null, targetLoadKg: null }
    const suggestion =
      exercise.kind === 'cardio' ? null : progression(exercise.kind, exercise.compound, none, last?.sets ?? [], exercise.timed, last?.rpe ?? null)
    items = [...items, { target: null, planned: null, original: null, exercise, missing: false, alternatives: [], last, suggestion, sets: [set] }]
  }
  // A set logged with the warm-up skipped starts the clock.
  return tidy({ ...v, session: { ...v.session, startedAt: v.session.startedAt ?? at }, items })
}

function applyLocal(op: Op) {
  const id = op.sessionId
  switch (op.kind) {
    case 'create': {
      const view = createView(id, op.json)
      qc.setQueryData(sessionKey(id), view)
      syncToday(view)
      return
    }
    case 'begin':
      editViews(id, (v) => ({ ...v, session: { ...v.session, startedAt: v.session.startedAt ?? iso(op.at) } }))
      break
    case 'routine':
      editViews(id, (v) => ({ ...v, session: { ...v.session, [op.part === 'warmup' ? 'warmupDone' : 'cooldownDone']: op.done } }))
      break
    case 'swap':
      editViews(id, (v) => {
        const swaps = { ...v.session.swaps }
        if (op.exerciseId && op.exerciseId !== op.plannedExerciseId) swaps[String(op.plannedExerciseId)] = op.exerciseId
        else delete swaps[String(op.plannedExerciseId)]
        // As on the server: a target the coach set for today goes with the exercise it chose.
        const { [String(op.plannedExerciseId)]: _, ...targets } = v.session.targets ?? {}
        return rebuild(v, { ...v.session, swaps, targets })
      })
      break
    case 'skip':
      editViews(id, (v) => {
        const others = (v.session.skipped ?? []).filter((x) => x !== op.plannedExerciseId)
        return { ...v, session: { ...v.session, skipped: op.skipped ? [...others, op.plannedExerciseId] : others } }
      })
      break
    case 'addSet':
      editViews(id, (v) => addSet(v, op))
      break
    case 'deleteSet':
      editViews(id, (v) => tidy({ ...v, items: v.items.map((i) => ({ ...i, sets: i.sets.filter((s) => s.id !== op.setId) })) }))
      break
    case 'finish': {
      const at = iso(op.json.at ?? Date.now())
      const { durationMin, rpe, notes } = op.json
      editViews(id, (v) => ({
        ...v,
        session: {
          ...v.session,
          durationMin,
          rpe: rpe ?? null,
          notes: notes ?? null,
          startedAt: v.session.startedAt ?? at,
          finishedAt: v.session.finishedAt ?? at,
        },
      }))
      break
    }
    case 'deleteSession':
      for (const k of sessionIds(id)) qc.removeQueries({ queryKey: sessionKey(k), exact: true })
      editToday((d) => ({
        ...d,
        sessions: d.sessions.filter((s) => !sameSession(s.id, id)),
        week: d.week.filter((s) => !sameSession(s.id, id)),
        recent: d.recent.filter((s) => !sameSession(s.id, id)),
      }))
      return
  }
  const view = cachedView(id)
  if (view) syncToday(view)
}

// A change that undoes one still queued (and not on its way) cancels both: nothing to send.
function enqueue(op: Op) {
  const waiting = (o: Queued) => o.seq !== sending
  if (op.kind === 'deleteSession') {
    const created = box.ops.find((o) => o.kind === 'create' && o.sessionId === op.sessionId && waiting(o))
    // Whatever was queued for it no longer matters (what is on its way finishes first).
    box.ops = box.ops.filter((o) => !(sameSession(o.sessionId, op.sessionId) && waiting(o)))
    if (created) return
  }
  if (op.kind === 'deleteSet') {
    const added = box.ops.find((o) => o.kind === 'addSet' && o.setId === op.setId && waiting(o))
    if (added) {
      box.ops = box.ops.filter((o) => o !== added)
      return
    }
  }
  box.ops.push({ ...op, seq: ++box.seq, owner: me() })
}

// Bumped by every local change: a read that was on its way meanwhile must not overwrite it (readOffline).
let edits = 0

/** Make a change to a session: on the phone now, on the server as soon as it answers. */
export function perform(op: Op) {
  applyLocal(op)
  edits++
  enqueue(op)
  changed()
  saveCache(qc)
  void flush()
}

// ---- sending

class Retry extends Error {}

// One request with a time limit: no answer (or a server in trouble) = try again later; any other
// refusal drops the change. `gone`: a 404 means it is already done (a delete sent twice).
async function call<R extends { ok: boolean; status: number; json(): Promise<unknown> }>(fn: (init: RequestInit) => Promise<R>, gone = false) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(new OfflineError()), TIMEOUT_MS)
  let res: R
  try {
    res = await fn({ signal: ctrl.signal })
  } catch {
    throw new Retry()
  } finally {
    clearTimeout(timer)
  }
  if (res.ok) return (await res.json()) as SuccessBody<R>
  if (gone && res.status === 404) return null
  if (res.status >= 500 || [401, 408, 429].includes(res.status)) throw new Retry()
  throw new Error(`HTTP ${res.status}`)
}

// The server made the session: its real id everywhere (cache, Oggi, the rest timer kept on the phone).
function madeSession(temp: number, row: { id: number; userId: number; clientId: string | null }) {
  box.ids[temp] = row.id
  const view = qc.getQueryData<SessionView>(sessionKey(temp))
  if (view)
    qc.setQueryData(sessionKey(row.id), {
      ...view,
      session: { ...view.session, id: row.id, userId: row.userId, clientId: row.clientId },
      items: view.items.map((i) => ({ ...i, sets: i.sets.map((s) => ({ ...s, sessionId: row.id })) })),
    })
  editToday((d) => ({
    ...d,
    sessions: d.sessions.map((s) => (s.id === temp ? { ...s, id: row.id } : s)),
    week: d.week.map((s) => (s.id === temp ? { ...s, id: row.id } : s)),
  }))
  try {
    for (const k of Object.keys(localStorage))
      for (const prefix of [`ht.rest.${temp}`, `ht.run.${temp}.`])
        if (k === prefix || (prefix.endsWith('.') && k.startsWith(prefix))) {
          localStorage.setItem(k.replace(String(temp), String(row.id)), localStorage.getItem(k)!)
          localStorage.removeItem(k)
        }
  } catch {
    // Storage unavailable: the timers start again.
  }
}

async function send(op: Queued) {
  const tr = api.training
  const sid = realId(op.sessionId)
  // Its session never reached the server (refused): nothing to change there.
  if (op.kind !== 'create' && sid < 0) return
  const param = { param: { id: String(sid) } }
  switch (op.kind) {
    case 'create': {
      const row = await call((init) => tr.sessions.$post({ json: op.json }, { init }))
      madeSession(op.sessionId, row!)
      return
    }
    case 'begin':
      await call((init) => tr.sessions[':id'].start.$post({ ...param, json: { at: op.at } }, { init }))
      return
    case 'routine':
      await call((init) => tr.sessions[':id'].routine.$put({ ...param, json: { part: op.part, done: op.done } }, { init }))
      return
    case 'swap':
      await call((init) => tr.sessions[':id'].swap.$put({ ...param, json: { plannedExerciseId: op.plannedExerciseId, exerciseId: op.exerciseId } }, { init }))
      return
    case 'skip':
      await call((init) => tr.sessions[':id'].skip.$put({ ...param, json: { plannedExerciseId: op.plannedExerciseId, skipped: op.skipped } }, { init }))
      return
    case 'addSet': {
      const row = await call((init) => tr.sessions[':id'].sets.$post({ ...param, json: op.json }, { init }))
      box.ids[op.setId] = row!.id
      return
    }
    case 'deleteSet': {
      const setId = realId(op.setId)
      if (setId > 0) await call((init) => tr.sets[':id'].$delete({ param: { id: String(setId) } }, { init }), true)
      return
    }
    case 'finish':
      await call((init) => tr.sessions[':id'].finish.$post({ ...param, json: op.json }, { init }))
      return
    case 'deleteSession':
      await call((init) => tr.sessions[':id'].$delete(param, { init }), true)
      return
  }
}

let retryTimer: ReturnType<typeof setTimeout> | undefined
let retryDelay = 5000

/** Send what is queued, in order; stops at the first change the server does not answer, and tries again later. */
export async function flush() {
  if (sending !== null) return
  clearTimeout(retryTimer)
  const owner = me()
  let sent = false
  for (;;) {
    const op = box.ops.find((o) => o.owner === owner || o.owner === null)
    if (!op) break
    sending = op.seq
    changed()
    try {
      await send(op)
      sent = true
      retryDelay = 5000
    } catch (e) {
      if (e instanceof Retry) {
        sending = null
        changed()
        retryTimer = setTimeout(() => void flush(), retryDelay)
        retryDelay = Math.min(retryDelay * 2, 60_000)
        return
      }
      // Refused by the server (e.g. the session was deleted on another device): dropped, with what
      // depends on it.
      console.warn('offline: change refused by the server, dropped', op, e)
      if (op.kind === 'create') box.ops = box.ops.filter((o) => o.sessionId !== op.sessionId)
    }
    box.ops = box.ops.filter((o) => o.seq !== op.seq)
    sending = null
    changed()
  }
  // Left: changes of an account not known yet (the app is still loading it) or not signed in now.
  if (box.ops.length) retryTimer = setTimeout(() => void flush(), 60_000)
  // All sent: the server's copy (ids, kcal, the diary's training day) replaces the one made here.
  if (sent && !box.ops.length) await Promise.all(['training', 'day', 'history', 'progress'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
}

let started = false
/** Start sending: now, when the connection comes back and when the app returns to the foreground. */
export function startSync() {
  if (started) return
  started = true
  window.addEventListener('online', () => {
    retryDelay = 5000
    void flush()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void flush()
  })
  void flush()
}

// ---- reading with no connection

/**
 * A query that keeps working offline: `local` = answer from the cache without asking (changes
 * queued for it); otherwise ask the server with a time limit and, with no answer, fall back to the
 * cache or to `fallback`.
 */
export async function readOffline<T>(
  key: readonly unknown[],
  signal: AbortSignal,
  fetcher: (init: RequestInit) => Promise<T>,
  { local = false, fallback }: { local?: boolean; fallback?: () => T | null | undefined } = {},
): Promise<T> {
  const cached = qc.getQueryData<T>(key)
  if (local && cached !== undefined) return cached
  const ctrl = new AbortController()
  const stop = () => ctrl.abort(signal.reason)
  signal.addEventListener('abort', stop)
  const timer = setTimeout(() => ctrl.abort(new OfflineError()), 12_000)
  const before = edits
  try {
    const fresh = await fetcher({ signal: ctrl.signal })
    // Changed here while the answer was on its way: the answer is already old. The local copy stays;
    // once the change is sent, the cache is refreshed again (flush).
    const now = qc.getQueryData<T>(key)
    return edits !== before && now !== undefined ? now : fresh
  } catch (e) {
    if (!(e instanceof OfflineError)) throw e
    const backup = cached ?? fallback?.()
    if (backup == null) throw e
    return backup
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
  }
}

/**
 * Oggi for a day never loaded (a new day, offline): the latest day kept, with no sessions yet and
 * the program day worked out again (weekday, or the next in the rotation).
 */
export function todayFromCache(date: string): TrainingToday | null {
  const [key, prev] =
    qc
      .getQueriesData<TrainingToday>({ queryKey: ['training', 'today'] })
      .filter(([k, d]) => d && String(k[2]) < date)
      .sort(([a], [b]) => String(b[2]).localeCompare(String(a[2])))[0] ?? []
  if (!key || !prev) return null
  const days = prev.program?.days ?? []
  let suggestedDayId = prev.suggestedDayId
  const byWeekday = days.find((d) => d.weekday === weekdayOf(date))
  const trained = prev.sessions.filter((s) => s.programDayId && s.startedAt).at(-1)
  if (byWeekday) suggestedDayId = byWeekday.id
  else if (trained && days.length) suggestedDayId = days[(days.findIndex((d) => d.id === trained.programDayId) + 1) % days.length]!.id
  return { ...prev, suggestedDayId, sessions: [], week: mondayOf(String(key[2])) === mondayOf(date) ? prev.week : [] }
}
