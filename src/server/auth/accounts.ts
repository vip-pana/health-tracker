import { and, count, desc, eq, gt, isNull, ne, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { emailTokens, invites, sessions, userIdentities, users } from '../db/schema'
import type { GoogleIdentity } from './google'
import { seedExercises } from '../exercise-seed'
import { PRIVACY_VERSION } from './privacy'
import { deviceLabel } from './device'

/*
  Accounts without passwords (since 2026-11-04): you get in with a code sent to your email (or its link),
  or with Google. Sessions and invites are random secrets stored only as SHA-256.
*/
const DAY = 86_400_000
const SESSION_DAYS = 180
const INVITE_DAYS = 14
const CODE_MINUTES = 10
const MAX_CODE_ATTEMPTS = 5
const CODES_PER_HOUR = 3

// The password column stays (no table rebuild) but holds this for everyone: nothing ever matches it.
const NO_PASSWORD = '!'

// Accounts are created only with the consent boxes ticked (the routes require them): recorded with the notice version.
const consented = () => ({ consentAt: new Date(), consentVersion: PRIVACY_VERSION })

export const normalizeEmail = (email: string) => email.trim().toLowerCase()

// Random URL-safe secret (session tokens, invite codes, links) and the hash that is stored instead of it.
const secret = (bytes: number) => Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('base64url')
const hash = (value: string) => new Bun.CryptoHasher('sha256').update(value).digest('hex')
// Six digits, uniformly random (rejection sampling: no modulo bias).
function sixDigits() {
  for (;;) {
    const n = crypto.getRandomValues(new Uint32Array(1))[0]!
    if (n < 4_294_000_000) return String(n % 1_000_000).padStart(6, '0')
  }
}

export const needsSetup = () => (db.select({ n: count() }).from(users).get()?.n ?? 0) === 0

function newSession(userId: number) {
  const token = secret(32)
  db.insert(sessions)
    .values({ userId, tokenHash: hash(token), expiresAt: new Date(Date.now() + SESSION_DAYS * DAY) })
    .run()
  return token
}

/**
 * The user behind a bearer token, or null. Extends the session while it is used (sliding 180 days), and
 * names its device if it has none yet (sessions from before devices were recorded).
 */
export function userForToken(token: string, userAgent?: string) {
  const row = db
    .select({ id: sessions.id, userId: sessions.userId, lastUsedAt: sessions.lastUsedAt, device: sessions.device })
    .from(sessions)
    .where(and(eq(sessions.tokenHash, hash(token)), gt(sessions.expiresAt, new Date())))
    .get()
  if (!row) return null
  // At most one write a day per session (plus, once, its device).
  const stale = Date.now() - row.lastUsedAt.getTime() > DAY
  const device = row.device ? null : deviceLabel(userAgent)
  if (stale || device)
    db.update(sessions)
      .set({ ...(stale && { lastUsedAt: new Date(), expiresAt: new Date(Date.now() + SESSION_DAYS * DAY) }), ...(device && { device }) })
      .where(eq(sessions.id, row.id))
      .run()
  return row.userId
}

/** A session just started: which device it is (from the request's User-Agent). Returns its user. */
export function nameSession(token: string, userAgent: string | undefined) {
  const device = deviceLabel(userAgent)
  return db
    .update(sessions)
    .set({ device })
    .where(eq(sessions.tokenHash, hash(token)))
    .returning({ userId: sessions.userId, device: sessions.device })
    .get()
}

/** Where the user is signed in ("Dispositivi"), the most recently used first; `current` is this request's. */
export function listSessions(userId: number, currentToken: string) {
  const current = hash(currentToken)
  return db
    .select({ id: sessions.id, device: sessions.device, createdAt: sessions.createdAt, lastUsedAt: sessions.lastUsedAt, tokenHash: sessions.tokenHash })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())))
    .orderBy(desc(sessions.lastUsedAt), desc(sessions.id))
    .all()
    .map(({ tokenHash, ...s }) => ({ ...s, current: tokenHash === current }))
}

/** Sign out one other device. False when it is not one of the user's sessions, or it is this one (that is "Esci"). */
export const endSessionById = (userId: number, id: number, currentToken: string) =>
  db
    .delete(sessions)
    .where(and(eq(sessions.id, id), eq(sessions.userId, userId), ne(sessions.tokenHash, hash(currentToken))))
    .returning({ id: sessions.id })
    .all().length > 0

export const endSession = (token: string) =>
  db
    .delete(sessions)
    .where(eq(sessions.tokenHash, hash(token)))
    .run()

/**
 * The first account, while there is none: the owner. It takes id 1, so every row written before accounts
 * existed (user_id 1) is theirs, and it is the admin. Only from the tailnet (see the route), so no code.
 */
export function setupOwner(email: string) {
  if (!needsSetup()) return null
  db.insert(users)
    .values({ id: 1, email: normalizeEmail(email), passwordHash: NO_PASSWORD, isAdmin: true, ...consented() })
    .run()
  return newSession(1)
}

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

export const userByEmail = (email: string) =>
  db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.email, normalizeEmail(email)))
    .get()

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
    google: google ? google.email : null,
  }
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

/** Sign out every device but this one ("Esci da tutti gli altri dispositivi"). */
export const endOtherSessions = (userId: number, keepToken: string) =>
  db
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), ne(sessions.tokenHash, hash(keepToken))))
    .returning({ id: sessions.id })
    .all().length

// --- Email codes (sign-in, sign-up from an invite, confirming account deletion, a new email)

type CodeKind = (typeof emailTokens.$inferInsert)['kind']
export type EmailCode = { code: string; link: string }

/**
 * A new code + link for this email and purpose, or null when 3 were already sent in the last hour.
 * Earlier unused ones of the same kind stop working: only the latest email counts.
 */
function issueCode(kind: CodeKind, email: string, extra: { userId?: number; inviteId?: number } = {}): EmailCode | null {
  const address = normalizeEmail(email)
  const recent =
    db
      .select({ n: count() })
      .from(emailTokens)
      .where(and(eq(emailTokens.email, address), eq(emailTokens.kind, kind), gt(emailTokens.createdAt, new Date(Date.now() - 3_600_000))))
      .get()?.n ?? 0
  if (recent >= CODES_PER_HOUR) return null
  db.update(emailTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(emailTokens.email, address), eq(emailTokens.kind, kind), isNull(emailTokens.usedAt)))
    .run()
  const code = sixDigits()
  const link = secret(32)
  db.insert(emailTokens)
    .values({
      kind,
      email: address,
      ...extra,
      tokenHash: hash(link),
      codeHash: hash(`${address}:${code}`),
      expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000),
    })
    .run()
  return { code, link }
}

const live = () => and(isNull(emailTokens.usedAt), gt(emailTokens.expiresAt, new Date()))

/**
 * The row behind a typed code: the latest live one for that email and purpose. A wrong code counts an
 * attempt; at the fifth the row is used up and a new email is needed.
 */
function takeByCode(kind: CodeKind, email: string, code: string, userId?: number) {
  const address = normalizeEmail(email)
  const row = db
    .select()
    .from(emailTokens)
    .where(and(eq(emailTokens.email, address), eq(emailTokens.kind, kind), live(), userId === undefined ? undefined : eq(emailTokens.userId, userId)))
    .orderBy(desc(emailTokens.id))
    .get()
  if (!row) return null
  if (row.codeHash !== hash(`${address}:${code.trim()}`)) {
    const attempts = row.attempts + 1
    db.update(emailTokens)
      .set({ attempts, ...(attempts >= MAX_CODE_ATTEMPTS && { usedAt: new Date() }) })
      .where(eq(emailTokens.id, row.id))
      .run()
    return null
  }
  return use(row.id) ? row : null
}

// Marks a row used, once: two tabs with the same code or link cannot both get in.
const use = (id: number) =>
  db
    .update(emailTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(emailTokens.id, id), isNull(emailTokens.usedAt)))
    .returning({ id: emailTokens.id })
    .all().length > 0

const takeByLink = (link: string) => {
  const row = db
    .select()
    .from(emailTokens)
    .where(and(eq(emailTokens.tokenHash, hash(link)), live()))
    .get()
  return row && use(row.id) ? row : null
}

/** Sign-in: a code for an existing account. Null both when there is no such account and when too many were sent. */
export function startLogin(email: string) {
  const user = userByEmail(email)
  return user ? issueCode('login', user.email, { userId: user.id }) : null
}

/** Sign-up from an invite: the code is sent before anything is created. */
export function startSignUp(code: string, email: string): 'invalid' | 'taken' | 'busy' | EmailCode {
  const invite = openInvite(code)
  if (!invite) return 'invalid'
  if (userByEmail(email)) return 'taken'
  return issueCode('signup', email, { inviteId: invite.id }) ?? 'busy'
}

/** The account the confirmed signup row describes: created now, consented and verified, with its exercises. */
function finishSignUp(row: { email: string; inviteId: number | null }): Finished {
  return db.transaction(() => {
    const invite = row.inviteId ? db.select().from(invites).where(eq(invites.id, row.inviteId)).get() : undefined
    if (!invite || invite.usedBy || invite.expiresAt < new Date()) return 'invalid'
    if (userByEmail(row.email)) return 'taken'
    const user = db
      .insert(users)
      .values({ email: row.email, passwordHash: NO_PASSWORD, emailVerifiedAt: new Date(), ...consented() })
      .returning({ id: users.id })
      .get()
    db.update(invites)
      .set({ usedBy: user.id, usedAt: sql`(unixepoch())` })
      .where(eq(invites.id, invite.id))
      .run()
    seedExercises(user.id)
    return { token: newSession(user.id), signUp: true }
  })
}

// A session from a code or link; `signUp` when it also created the account (no "new sign-in" email then).
type Finished = 'invalid' | 'taken' | { token: string; signUp: boolean }

function finish(row: typeof emailTokens.$inferSelect | null): Finished {
  if (!row) return 'invalid'
  if (row.kind === 'signup') return finishSignUp(row)
  if (row.kind === 'login' && row.userId) {
    db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, row.userId)).run()
    return { token: newSession(row.userId), signUp: false }
  }
  return 'invalid'
}

/** The code typed in the app (sign-in or sign-up). */
export const finishWithCode = (kind: 'login' | 'signup', email: string, code: string) => finish(takeByCode(kind, email, code))

/** The link from the email (sign-in or sign-up, whichever it was for). */
export const finishWithLink = (link: string) => finish(takeByLink(link))

/** "Elimina account": the confirmation code is sent to the account's email. */
export function startDelete(userId: number) {
  const user = getUser(userId)
  return user ? issueCode('delete', user.email, { userId }) : null
}

/** True when the typed code confirms deleting this user's account. */
export function confirmDelete(userId: number, code: string) {
  const user = getUser(userId)
  const row = user ? takeByCode('delete', user.email, code) : null
  return !!row && row.userId === userId
}

// --- Changing the account's email

/**
 * "Cambia email", step 1: a code to the new address (proof that it is yours). The row holds the new
 * address until the code confirms it; nothing changes yet.
 */
export function startEmailChange(userId: number, email: string): 'same' | 'taken' | 'busy' | EmailCode {
  const user = getUser(userId)
  const address = normalizeEmail(email)
  if (!user || user.email === address) return 'same'
  if (userByEmail(address)) return 'taken'
  return issueCode('email_change', address, { userId }) ?? 'busy'
}

/**
 * Step 2: the code from the new address. The account takes it; codes and links still open for the old
 * one stop working. Ending the other sessions is up to the route (it knows which one to keep).
 */
export function finishEmailChange(userId: number, email: string, code: string): 'invalid' | 'taken' | { from: string; to: string } {
  const row = takeByCode('email_change', email, code, userId)
  if (!row) return 'invalid'
  return db.transaction(() => {
    const user = getUser(userId)
    if (!user) return 'invalid'
    // Someone may have signed up with it while the code was on its way.
    if (userByEmail(row.email)) return 'taken'
    db.update(users).set({ email: row.email, emailVerifiedAt: new Date() }).where(eq(users.id, userId)).run()
    db.update(emailTokens)
      .set({ usedAt: new Date() })
      .where(and(isNull(emailTokens.usedAt), sql`(${emailTokens.userId} = ${userId} or ${emailTokens.email} = ${user.email})`))
      .run()
    return { from: user.email, to: row.email }
  })
}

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

/** A new account from an invite, with Google (the address comes verified). */
export function googleSignUp(code: string, g: GoogleIdentity): 'invalid' | 'taken' | { token: string } {
  return db.transaction(() => {
    const invite = openInvite(code)
    if (!invite) return 'invalid'
    if (identityOwner(g) || db.select({ id: users.id }).from(users).where(eq(users.email, g.email)).get()) return 'taken'
    const user = db
      .insert(users)
      .values({ email: g.email, passwordHash: NO_PASSWORD, emailVerifiedAt: new Date(), ...consented() })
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

/** Unlink Google: signing in by email code still works. */
export function unlinkGoogle(userId: number) {
  db.delete(userIdentities)
    .where(and(eq(userIdentities.userId, userId), eq(userIdentities.provider, 'google')))
    .run()
}
