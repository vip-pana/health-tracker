import { and, eq, lt, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { aiCalls, aiProposals } from '../db/schema'
import { uid } from '../auth/user'
import { EXPIRED } from './texts'

// Every coach call costs money: one generation at a time and a daily cap, enforced here
// (the app also disables its buttons, but the server is what actually protects the bill).
// A draft (all its attempts together) gets at most `generationSeconds`: a typical one takes ~150 s.
// On top of the per-user caps, a ceiling for the whole app (all users together), so the bill has an upper
// bound whatever happens: ~€1–2 a day at most with GLM 5.2.
export const COACH_LIMITS = { proposalsPerDay: 10, chatPerDay: 50, generationSeconds: 360, appCallsPerDay: 400, appProposalsPerDay: 60 } as const

// A generation that never came back (server restart, provider hang) must not block forever: a minute
// past its deadline it is marked failed, so the chat card offers "Riprova" and new requests can start.
// The error is a code (EXPIRED): this runs for every user, whatever the language of the request.
export const expireStale = () =>
  db
    .update(aiProposals)
    .set({ status: 'errore', error: EXPIRED, updatedAt: sql`(unixepoch())` })
    .where(and(eq(aiProposals.status, 'in_corso'), lt(aiProposals.createdAt, sql`(unixepoch() - ${COACH_LIMITS.generationSeconds + 60})`)))
    .run()

export function coachBusy() {
  expireStale()
  return !!db
    .select({ id: aiProposals.id })
    .from(aiProposals)
    .where(and(eq(aiProposals.userId, uid()), eq(aiProposals.status, 'in_corso')))
    .get()
}

// Days are local (TZ), like serverToday().
const today = sql`date('now', 'localtime')`

export const proposalsToday = () =>
  db
    .select({ n: sql<number>`count(*)` })
    .from(aiProposals)
    .where(and(eq(aiProposals.userId, uid()), sql`date(${aiProposals.createdAt}, 'unixepoch', 'localtime') = ${today}`))
    .get()?.n ?? 0

// Chat messages sent today, from ai_calls (not from the chat itself, which the user can clear).
export const chatToday = () =>
  db
    .select({ n: sql<number>`count(*)` })
    .from(aiCalls)
    .where(and(eq(aiCalls.userId, uid()), eq(aiCalls.kind, 'chat'), sql`date(${aiCalls.createdAt}, 'unixepoch', 'localtime') = ${today}`))
    .get()?.n ?? 0

// Meal estimates ("Descrivi") share the chat's daily cap: both are short calls.
export const estimatesToday = () =>
  db
    .select({ n: sql<number>`count(*)` })
    .from(aiCalls)
    .where(and(eq(aiCalls.userId, uid()), eq(aiCalls.kind, 'stima_pasto'), sql`date(${aiCalls.createdAt}, 'unixepoch', 'localtime') = ${today}`))
    .get()?.n ?? 0

// Everyone's short calls and proposals today (the app-wide ceiling).
const appCallsToday = () =>
  db
    .select({ n: sql<number>`count(*)` })
    .from(aiCalls)
    .where(sql`date(${aiCalls.createdAt}, 'unixepoch', 'localtime') = ${today}`)
    .get()?.n ?? 0
const appProposalsToday = () =>
  db
    .select({ n: sql<number>`count(*)` })
    .from(aiProposals)
    .where(sql`date(${aiProposals.createdAt}, 'unixepoch', 'localtime') = ${today}`)
    .get()?.n ?? 0

/**
 * Why a short call (chat message, meal estimate) must be refused, or null. When it may go ahead it is
 * recorded right away, in the same synchronous step as the check, so parallel requests cannot slip past.
 */
export function takeQuickCall(kind: 'chat' | 'stima_pasto'): 'coach_chat_limit' | 'coach_app_limit' | null {
  if (chatToday() + estimatesToday() >= COACH_LIMITS.chatPerDay) return 'coach_chat_limit'
  if (appCallsToday() >= COACH_LIMITS.appCallsPerDay) return 'coach_app_limit'
  db.insert(aiCalls).values({ userId: uid(), kind }).run()
  return null
}

// Why a request for `count` new proposals must be refused, or null when it can go ahead.
export function proposalBlock(count = 1): 'coach_busy' | 'coach_daily_limit' | 'coach_app_limit' | null {
  if (coachBusy()) return 'coach_busy'
  if (proposalsToday() + count > COACH_LIMITS.proposalsPerDay) return 'coach_daily_limit'
  if (appProposalsToday() + count > COACH_LIMITS.appProposalsPerDay) return 'coach_app_limit'
  return null
}
