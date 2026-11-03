import { and, eq, lt, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { aiCalls, aiProposals, coachMessages } from '../db/schema'
import { uid } from '../auth/user'

// Every coach call costs money: one generation at a time and a daily cap, enforced here
// (the app also disables its buttons, but the server is what actually protects the bill).
// A draft (all its attempts together) gets at most `generationSeconds`: a typical one takes ~150 s.
export const COACH_LIMITS = { proposalsPerDay: 10, chatPerDay: 50, generationSeconds: 360 } as const

// A generation that never came back (server restart, provider hang) must not block forever: a minute
// past its deadline it is marked failed, so the chat card offers "Riprova" and new requests can start.
export const expireStale = () =>
  db
    .update(aiProposals)
    .set({ status: 'errore', error: 'Tempo scaduto: il servizio AI non ha risposto in tempo', updatedAt: sql`(unixepoch())` })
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

export const chatToday = () =>
  db
    .select({ n: sql<number>`count(*)` })
    .from(coachMessages)
    // Only typed messages cost a model call; quick actions are counted as proposals.
    .where(
      and(
        eq(coachMessages.userId, uid()),
        eq(coachMessages.role, 'user'),
        eq(coachMessages.kind, 'text'),
        sql`date(${coachMessages.createdAt}, 'unixepoch', 'localtime') = ${today}`,
      ),
    )
    .get()?.n ?? 0

// Meal estimates ("Descrivi") share the chat's daily cap: both are short calls.
export const estimatesToday = () =>
  db
    .select({ n: sql<number>`count(*)` })
    .from(aiCalls)
    .where(and(eq(aiCalls.userId, uid()), eq(aiCalls.kind, 'stima_pasto'), sql`date(${aiCalls.createdAt}, 'unixepoch', 'localtime') = ${today}`))
    .get()?.n ?? 0

// Why a request for `count` new proposals must be refused, or null when it can go ahead.
export function proposalBlock(count = 1): 'coach_busy' | 'coach_daily_limit' | null {
  if (coachBusy()) return 'coach_busy'
  if (proposalsToday() + count > COACH_LIMITS.proposalsPerDay) return 'coach_daily_limit'
  return null
}
