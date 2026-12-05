import { eq, getTableName, is } from 'drizzle-orm'
import { SQLiteTable, type SQLiteColumn } from 'drizzle-orm/sqlite-core'
import { db, sqlite } from '../db/client'
import * as schema from '../db/schema'
import { emailTokens, invites, sessions, users } from '../db/schema'
import { deleteUserVideos } from '../video'

/*
  GDPR on the user's side (see /privacy and SPEC "Privacy"):
  - consent: explicit, for health data (art. 9.2.a), tied to the notice version it was given for;
  - export: everything the app holds about the user, as JSON (art. 15 and 20);
  - deletion: the account and all its data (art. 17), which is also how consent is withdrawn.
  Export and deletion cover every table with a user_id, read from the schema: a table added later is
  included without touching this file.
*/

/** Date of the privacy notice in force. Changing it asks every user for consent again. */
export const PRIVACY_VERSION = '2026-12-05'

// Account tables handled apart: the user row itself, its sessions and email links (secrets, never exported),
// and the invites it created.
const ACCOUNT_TABLES = new Set<unknown>([users, sessions, invites, emailTokens])
type UserTable = SQLiteTable & { userId: SQLiteColumn }
const userTables = () => (Object.values(schema) as unknown[]).filter((t): t is UserTable => is(t, SQLiteTable) && 'userId' in t && !ACCOUNT_TABLES.has(t))

export const giveConsent = (userId: number) =>
  db.update(users).set({ consentAt: new Date(), consentVersion: PRIVACY_VERSION }).where(eq(users.id, userId)).run()

/** Everything about the user, table by table; no password hash, no session tokens. */
export function exportData(userId: number) {
  const user = db.select().from(users).where(eq(users.id, userId)).get()
  if (!user) return null
  const { passwordHash: _secret, ...account } = user
  const data: Record<string, unknown[]> = {}
  for (const t of userTables()) {
    const rows = db.select().from(t).where(eq(t.userId, userId)).all()
    if (rows.length) data[getTableName(t)] = rows
  }
  data.invites = db
    .select({ createdAt: invites.createdAt, expiresAt: invites.expiresAt, usedAt: invites.usedAt })
    .from(invites)
    .where(eq(invites.userId, userId))
    .all()
  // Where the account is signed in, without the tokens.
  data.sessions = db
    .select({ device: sessions.device, createdAt: sessions.createdAt, lastUsedAt: sessions.lastUsedAt, expiresAt: sessions.expiresAt })
    .from(sessions)
    .where(eq(sessions.userId, userId))
    .all()
  return { exportedAt: new Date().toISOString(), privacyVersion: PRIVACY_VERSION, account, data }
}

/**
 * Delete the account and every row it owns, in one transaction. Foreign keys between the user's own
 * rows (plan → options → items…) are checked at commit, when all of them are gone. The owner (admin)
 * cannot delete themselves here: their account holds the app's original data and the invites.
 */
export function deleteAccount(userId: number): 'ok' | 'owner' | 'not_found' {
  const user = db.select({ isAdmin: users.isAdmin }).from(users).where(eq(users.id, userId)).get()
  if (!user) return 'not_found'
  if (user.isAdmin) return 'owner'
  // Video files live on disk, outside the tables walked below.
  deleteUserVideos(userId)
  db.transaction((tx) => {
    sqlite.run('PRAGMA defer_foreign_keys = ON')
    for (const t of userTables()) tx.delete(t).where(eq(t.userId, userId)).run()
    // Sessions and the invites they created go with the user (cascade); invites they used keep no link.
    tx.delete(users).where(eq(users.id, userId)).run()
  })
  return 'ok'
}
