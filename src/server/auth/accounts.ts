import { and, count, eq, gt, isNull, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { invites, sessions, users } from '../db/schema'
import { seedExercises } from '../exercise-seed'

const DAY = 86_400_000
const SESSION_DAYS = 180
const INVITE_DAYS = 14
export const MIN_PASSWORD = 8

export const normalizeEmail = (email: string) => email.trim().toLowerCase()

// Random URL-safe secret (session tokens, invite codes) and the hash that is stored instead of it.
const secret = (bytes: number) => Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('base64url')
const hash = (value: string) => new Bun.CryptoHasher('sha256').update(value).digest('hex')

export const needsSetup = () => (db.select({ n: count() }).from(users).get()?.n ?? 0) === 0

function newSession(userId: number) {
  const token = secret(32)
  db.insert(sessions)
    .values({ userId, tokenHash: hash(token), expiresAt: new Date(Date.now() + SESSION_DAYS * DAY) })
    .run()
  return token
}

/** The user behind a bearer token, or null. Extends the session while it is used (sliding 180 days). */
export function userForToken(token: string) {
  const row = db
    .select({ id: sessions.id, userId: sessions.userId, lastUsedAt: sessions.lastUsedAt })
    .from(sessions)
    .where(and(eq(sessions.tokenHash, hash(token)), gt(sessions.expiresAt, new Date())))
    .get()
  if (!row) return null
  // At most one write a day per session.
  if (Date.now() - row.lastUsedAt.getTime() > DAY)
    db.update(sessions)
      .set({ lastUsedAt: new Date(), expiresAt: new Date(Date.now() + SESSION_DAYS * DAY) })
      .where(eq(sessions.id, row.id))
      .run()
  return row.userId
}

export const endSession = (token: string) =>
  db
    .delete(sessions)
    .where(eq(sessions.tokenHash, hash(token)))
    .run()

/**
 * The first account, while there is none: the owner. It takes id 1, so every row written before accounts
 * existed (user_id 1) is theirs, and it is the admin.
 */
export async function setupOwner(email: string, password: string) {
  if (!needsSetup()) return null
  db.insert(users)
    .values({ id: 1, email: normalizeEmail(email), passwordHash: await Bun.password.hash(password), isAdmin: true })
    .run()
  return newSession(1)
}

export async function login(email: string, password: string) {
  const user = db
    .select()
    .from(users)
    .where(eq(users.email, normalizeEmail(email)))
    .get()
  // Verify against a dummy hash when the email is unknown, so both cases take the same time.
  const ok = await Bun.password.verify(password, user?.passwordHash ?? DUMMY_HASH)
  return user && ok ? newSession(user.id) : null
}
const DUMMY_HASH = await Bun.password.hash('not-a-real-password')

export function createInvite(userId: number) {
  const code = secret(12)
  const expiresAt = new Date(Date.now() + INVITE_DAYS * DAY)
  db.insert(invites)
    .values({ userId, codeHash: hash(code), expiresAt })
    .run()
  return { code, expiresAt }
}

const openInvite = (code: string) =>
  db
    .select()
    .from(invites)
    .where(and(eq(invites.codeHash, hash(code)), isNull(invites.usedBy), gt(invites.expiresAt, new Date())))
    .get()

export const inviteValid = (code: string) => !!openInvite(code)

/** A new account from an invite: 'invalid' (used, expired, unknown), 'taken' (email exists) or the session token. */
export async function signUp(code: string, email: string, password: string): Promise<'invalid' | 'taken' | { token: string }> {
  const passwordHash = await Bun.password.hash(password)
  const address = normalizeEmail(email)
  return db.transaction((tx) => {
    const invite = openInvite(code)
    if (!invite) return 'invalid'
    if (tx.select({ id: users.id }).from(users).where(eq(users.email, address)).get()) return 'taken'
    const user = tx.insert(users).values({ email: address, passwordHash }).returning({ id: users.id }).get()
    tx.update(invites)
      .set({ usedBy: user.id, usedAt: sql`(unixepoch())` })
      .where(eq(invites.id, invite.id))
      .run()
    // Their own exercise catalog, like the owner's.
    seedExercises(user.id)
    return { token: newSession(user.id) }
  })
}

export const getUser = (id: number) => db.select({ id: users.id, email: users.email, isAdmin: users.isAdmin }).from(users).where(eq(users.id, id)).get()

// Invites someone created, newest first (for "Invita un amico").
export const listInvites = (userId: number) =>
  db
    .select({ id: invites.id, usedBy: users.email, usedAt: invites.usedAt, createdAt: invites.createdAt, expiresAt: invites.expiresAt })
    .from(invites)
    .leftJoin(users, eq(users.id, invites.usedBy))
    .where(eq(invites.userId, userId))
    .orderBy(sql`${invites.id} desc`)
    .all()
