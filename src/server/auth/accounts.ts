import { and, count, eq, gt, isNull, ne, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { invites, sessions, users } from '../db/schema'
import { seedExercises } from '../exercise-seed'
import { PRIVACY_VERSION } from './privacy'

const DAY = 86_400_000
const SESSION_DAYS = 180
const INVITE_DAYS = 14
export const MIN_PASSWORD = 8

/*
  argon2 is slow and takes ~64 MB on purpose, and login/sign-up can be called by anyone: at most a few
  hashes at a time, the rest is refused (HashBusy → 429) instead of piling up and starving the box.
*/
export class HashBusy extends Error {}
const MAX_HASHES = 4
let hashing = 0
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (hashing >= MAX_HASHES) throw new HashBusy('busy')
  hashing++
  try {
    return await fn()
  } finally {
    hashing--
  }
}
const hashPassword = (password: string) => slot(() => Bun.password.hash(password))
const checkPassword = (password: string, hash: string) => slot(() => Bun.password.verify(password, hash))

// Accounts are created only with the consent boxes ticked (the routes require them): recorded with the notice version.
const consented = () => ({ consentAt: new Date(), consentVersion: PRIVACY_VERSION })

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
    .values({ id: 1, email: normalizeEmail(email), passwordHash: await hashPassword(password), isAdmin: true, ...consented() })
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
  const ok = await checkPassword(password, user?.passwordHash ?? DUMMY_HASH)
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
  // A wrong code costs nothing: checked before the (slow) hash, and again inside the transaction.
  if (!openInvite(code)) return 'invalid'
  const passwordHash = await hashPassword(password)
  const address = normalizeEmail(email)
  return db.transaction((tx) => {
    const invite = openInvite(code)
    if (!invite) return 'invalid'
    if (tx.select({ id: users.id }).from(users).where(eq(users.email, address)).get()) return 'taken'
    const user = tx
      .insert(users)
      .values({ email: address, passwordHash, ...consented() })
      .returning({ id: users.id })
      .get()
    tx.update(invites)
      .set({ usedBy: user.id, usedAt: sql`(unixepoch())` })
      .where(eq(invites.id, invite.id))
      .run()
    // Their own exercise catalog, like the owner's.
    seedExercises(user.id)
    return { token: newSession(user.id) }
  })
}

export function getUser(id: number) {
  const user = db
    .select({ id: users.id, email: users.email, isAdmin: users.isAdmin, consentVersion: users.consentVersion })
    .from(users)
    .where(eq(users.id, id))
    .get()
  if (!user) return undefined
  const { consentVersion, ...rest } = user
  // No consent yet, or given for an older notice: the app asks before anything else.
  return { ...rest, needsConsent: consentVersion !== PRIVACY_VERSION }
}

/** The user's password, checked again before something irreversible (deleting the account). */
export async function passwordMatches(userId: number, password: string) {
  const user = db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, userId)).get()
  return !!user && (await checkPassword(password, user.passwordHash))
}

// Invites someone created, newest first (for "Invita un amico").
export const listInvites = (userId: number) =>
  db
    .select({ id: invites.id, usedBy: users.email, usedAt: invites.usedAt, createdAt: invites.createdAt, expiresAt: invites.expiresAt })
    .from(invites)
    .leftJoin(users, eq(users.id, invites.usedBy))
    .where(eq(invites.userId, userId))
    .orderBy(sql`${invites.id} desc`)
    .all()

/** Change the password (the current one is required) and sign out every other device. */
export async function changePassword(userId: number, current: string, next: string, keepToken: string): Promise<'ok' | 'wrong_password'> {
  const user = db.select().from(users).where(eq(users.id, userId)).get()
  if (!user || !(await checkPassword(current, user.passwordHash))) return 'wrong_password'
  db.update(users)
    .set({ passwordHash: await hashPassword(next) })
    .where(eq(users.id, userId))
    .run()
  endOtherSessions(userId, keepToken)
  return 'ok'
}

/** Sign out every device but this one ("Esci da tutti gli altri dispositivi"). */
export const endOtherSessions = (userId: number, keepToken: string) =>
  db
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), ne(sessions.tokenHash, hash(keepToken))))
    .returning({ id: sessions.id })
    .all().length
