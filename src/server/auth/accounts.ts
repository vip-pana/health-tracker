import { and, count, eq, gt, isNull, ne, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { emailTokens, invites, sessions, userIdentities, users } from '../db/schema'
import type { GoogleIdentity } from './google'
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

// Password of accounts made with Google only: not an argon2 hash, so no password ever matches it.
const NO_PASSWORD = '!'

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
  // Verify against a dummy hash when the email is unknown (or the account has no password), so all cases take the same time.
  const hashed = user && user.passwordHash !== NO_PASSWORD ? user.passwordHash : DUMMY_HASH
  const ok = await checkPassword(password, hashed)
  return user && ok && hashed !== DUMMY_HASH ? newSession(user.id) : null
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
  const user = db.select().from(users).where(eq(users.id, id)).get()
  if (!user) return undefined
  const google = db
    .select({ email: userIdentities.email })
    .from(userIdentities)
    .where(and(eq(userIdentities.userId, id), eq(userIdentities.provider, 'google')))
    .get()
  return {
    id: user.id,
    email: user.email,
    isAdmin: user.isAdmin,
    // No consent yet, or given for an older notice: the app asks before anything else.
    needsConsent: user.consentVersion !== PRIVACY_VERSION,
    hasPassword: user.passwordHash !== NO_PASSWORD,
    emailVerified: !!user.emailVerifiedAt,
    google: google ? google.email : null,
  }
}

/** The user's password, checked again before something irreversible (deleting the account). */
export async function passwordMatches(userId: number, password: string) {
  const user = db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, userId)).get()
  return !!user && user.passwordHash !== NO_PASSWORD && (await checkPassword(password, user.passwordHash))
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
  if (!user) return 'wrong_password'
  // An account made with Google has no password yet: it sets one (needed, e.g., to delete the account).
  if (user.passwordHash !== NO_PASSWORD && !(await checkPassword(current, user.passwordHash))) return 'wrong_password'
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

// --- Google (see google.ts for the token check)

const identityOwner = (g: GoogleIdentity) =>
  db
    .select({ userId: userIdentities.userId })
    .from(userIdentities)
    .where(and(eq(userIdentities.provider, 'google'), eq(userIdentities.subject, g.subject)))
    .get()?.userId

const linkIdentity = (userId: number, g: GoogleIdentity) =>
  db.insert(userIdentities).values({ userId, provider: 'google', subject: g.subject, email: g.email }).run()

/**
 * Sign in with Google: the linked account, or the account with the same (Google-verified) email, which
 * gets linked on the way. Null when no account matches: without an invite nobody new gets in.
 */
export function googleLogin(g: GoogleIdentity) {
  const linked = identityOwner(g)
  if (linked) return newSession(linked)
  const user = db.select({ id: users.id }).from(users).where(eq(users.email, g.email)).get()
  if (!user) return null
  linkIdentity(user.id, g)
  return newSession(user.id)
}

/** A new account from an invite, with Google instead of a password. */
export function googleSignUp(code: string, g: GoogleIdentity): 'invalid' | 'taken' | { token: string } {
  return db.transaction(() => {
    const invite = openInvite(code)
    if (!invite) return 'invalid'
    if (identityOwner(g) || db.select({ id: users.id }).from(users).where(eq(users.email, g.email)).get()) return 'taken'
    const user = db
      .insert(users)
      .values({ email: g.email, passwordHash: NO_PASSWORD, ...consented() })
      .returning({ id: users.id })
      .get()
    linkIdentity(user.id, g)
    db.update(invites)
      .set({ usedBy: user.id, usedAt: sql`(unixepoch())` })
      .where(eq(invites.id, invite.id))
      .run()
    seedExercises(user.id)
    return { token: newSession(user.id) }
  })
}

/** Link Google to a signed-in account (Impostazioni). 'taken' when that Google account is already someone else's. */
export function linkGoogle(userId: number, g: GoogleIdentity): 'ok' | 'taken' {
  const owner = identityOwner(g)
  if (owner === userId) return 'ok'
  if (owner) return 'taken'
  db.delete(userIdentities)
    .where(and(eq(userIdentities.userId, userId), eq(userIdentities.provider, 'google')))
    .run()
  linkIdentity(userId, g)
  return 'ok'
}

/** Unlink Google; refused for accounts with no password, which would have no way to sign in. */
export function unlinkGoogle(userId: number): 'ok' | 'no_password' {
  if (!getUser(userId)?.hasPassword) return 'no_password'
  db.delete(userIdentities)
    .where(and(eq(userIdentities.userId, userId), eq(userIdentities.provider, 'google')))
    .run()
  return 'ok'
}

// --- One-time links by email (password reset, address confirmation)

const LINK_MINUTES = { reset: 30, verify: 24 * 60 } as const
type LinkKind = keyof typeof LINK_MINUTES

const findLink = (token: string, kind: LinkKind) =>
  db
    .select()
    .from(emailTokens)
    .where(and(eq(emailTokens.tokenHash, hash(token)), eq(emailTokens.kind, kind), isNull(emailTokens.usedAt), gt(emailTokens.expiresAt, new Date())))
    .get()

/** Links of this kind sent to the user in the last hour (at most 3: a mailbox is not a target). */
const linksLastHour = (userId: number, kind: LinkKind) =>
  db
    .select({ n: count() })
    .from(emailTokens)
    .where(and(eq(emailTokens.userId, userId), eq(emailTokens.kind, kind), gt(emailTokens.createdAt, new Date(Date.now() - 3_600_000))))
    .get()?.n ?? 0

/** A new link for the user (the previous unused ones of the same kind stop working), or null if too many lately. */
export function issueLink(userId: number, kind: LinkKind) {
  if (linksLastHour(userId, kind) >= 3) return null
  db.update(emailTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(emailTokens.userId, userId), eq(emailTokens.kind, kind), isNull(emailTokens.usedAt)))
    .run()
  const token = secret(32)
  db.insert(emailTokens)
    .values({ userId, kind, tokenHash: hash(token), expiresAt: new Date(Date.now() + LINK_MINUTES[kind] * 60_000) })
    .run()
  return token
}

export const linkValid = (token: string, kind: LinkKind) => !!findLink(token, kind)

export const userByEmail = (email: string) =>
  db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.email, normalizeEmail(email)))
    .get()

/**
 * "Password dimenticata": a new password from the emailed link. The link is used up, every session is
 * signed out (whoever else was in, is not any more) and this device gets a new one. The address is
 * proved too. Accounts made with Google get their first password the same way.
 */
export async function resetPassword(token: string, password: string): Promise<'invalid' | { token: string }> {
  const link = findLink(token, 'reset')
  if (!link) return 'invalid'
  const passwordHash = await hashPassword(password)
  // Checked again after the (slow) hash: two tabs with the same link must not both get in.
  const used = db
    .update(emailTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(emailTokens.id, link.id), isNull(emailTokens.usedAt)))
    .returning({ id: emailTokens.id })
    .all()
  if (!used.length) return 'invalid'
  db.update(users).set({ passwordHash, emailVerifiedAt: new Date() }).where(eq(users.id, link.userId)).run()
  db.delete(sessions).where(eq(sessions.userId, link.userId)).run()
  return { token: newSession(link.userId) }
}

/** The confirmation link: marks the address as the user's. */
export function confirmEmail(token: string) {
  const link = findLink(token, 'verify')
  if (!link) return false
  db.update(emailTokens).set({ usedAt: new Date() }).where(eq(emailTokens.id, link.id)).run()
  db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, link.userId)).run()
  return true
}
