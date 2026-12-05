import { and, desc, eq, gte, inArray, isNull } from 'drizzle-orm'
import { db } from './db/client'
import { feedback, users } from './db/schema'
import { uid } from './auth/user'
import { getUser } from './auth/accounts'
import { sendEmail } from './email'
import type { FeedbackStatus, FeedbackType } from '../shared/feedback'

/*
  Reports from the users to the team (SPEC "Segnalazioni"). Each user writes only their own; the admins
  (users.is_admin) read everyone's here, with the sender's email, and get a weekly email with the new ones.
*/

export type NewFeedback = { type: FeedbackType; text: string; source: 'chat' | 'impostazioni'; page?: string | null; device?: string | null }

export function createFeedback(f: NewFeedback) {
  return db
    .insert(feedback)
    .values({
      userId: uid(),
      type: f.type,
      text: f.text.trim(),
      source: f.source,
      page: f.page ?? null,
      device: f.device ?? null,
      version: process.env.APP_VERSION ?? null,
    })
    .returning({ id: feedback.id })
    .get()
}

export const isAdmin = () => !!getUser(uid())?.isAdmin

/** Every report, newest first, with who sent it. Admins only (the route checks). */
export function allFeedback() {
  return db
    .select({
      id: feedback.id,
      type: feedback.type,
      text: feedback.text,
      source: feedback.source,
      page: feedback.page,
      device: feedback.device,
      version: feedback.version,
      status: feedback.status,
      createdAt: feedback.createdAt,
      email: users.email,
    })
    .from(feedback)
    .innerJoin(users, eq(users.id, feedback.userId))
    .orderBy(desc(feedback.createdAt), desc(feedback.id))
    .all()
}

/** An admin moves a report along (vista, in lavorazione, fatta, scartata). False when there is no such report. */
export function setFeedbackStatus(id: number, status: FeedbackStatus) {
  return db.update(feedback).set({ status, updatedAt: new Date() }).where(eq(feedback.id, id)).returning({ id: feedback.id }).all().length > 0
}

const TYPE_LABEL: Record<FeedbackType, string> = { problema: 'Problemi', idea: 'Idee', non_mi_piace: 'Non mi piace' }

/**
 * The weekly email to the admins: the reports that were in no email yet, by type. Nothing is sent when there
 * is nothing new. In Italian: it is for the team, not for the users.
 */
export async function sendFeedbackDigest(now = new Date()) {
  const fresh = db
    .select({ id: feedback.id, type: feedback.type, text: feedback.text, page: feedback.page, device: feedback.device, email: users.email })
    .from(feedback)
    .innerJoin(users, eq(users.id, feedback.userId))
    .where(isNull(feedback.digestedAt))
    .orderBy(feedback.id)
    .all()
  const admins = db.select({ email: users.email }).from(users).where(eq(users.isAdmin, true)).all()
  if (!fresh.length || !admins.length) return 0
  const lines = (Object.keys(TYPE_LABEL) as FeedbackType[]).flatMap((type) => {
    const of = fresh.filter((f) => f.type === type)
    return of.length
      ? [
          `${TYPE_LABEL[type]} (${of.length})`,
          ...of.map((f) => `- ${f.text.replace(/\s+/g, ' ')} — ${f.email}${f.page ? `, ${f.page}` : ''}${f.device ? `, ${f.device}` : ''}`),
          '',
        ]
      : []
  })
  const text = [`${fresh.length} segnalazioni nuove questa settimana.`, '', ...lines, 'Tutte in Impostazioni → Segnalazioni.'].join('\n')
  const subject = `Segnalazioni della settimana: ${fresh.length}`
  for (const a of admins) await sendEmail({ to: a.email, subject, text })
  db.update(feedback)
    .set({ digestedAt: now })
    .where(
      and(
        isNull(feedback.digestedAt),
        inArray(
          feedback.id,
          fresh.map((f) => f.id),
        ),
      ),
    )
    .run()
  return fresh.length
}

// True when a digest already went out today (some report carries today's digestedAt).
function digestedToday(now: Date) {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  return !!db.select({ id: feedback.id }).from(feedback).where(gte(feedback.digestedAt, start)).limit(1).get()
}

/**
 * Monday from 9 (server time), checked every hour: the first check after 9 sends it, so a restart around
 * that time only delays it; a digest already sent today is not sent again.
 */
export function startFeedbackDigest() {
  setInterval(() => {
    const now = new Date()
    if (now.getDay() === 1 && now.getHours() >= 9 && !digestedToday(now)) void sendFeedbackDigest(now).catch((e) => console.error('feedback digest failed', e))
  }, 60 * 60_000)
}
