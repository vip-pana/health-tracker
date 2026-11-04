/*
  Development only: load a "Scarica i miei dati" export (Impostazioni → Account, a JSON file) into the
  local database, so the app can be tried on real data without copying the production database (and
  without anyone else's data).

    bun scripts/import-export.ts ~/Downloads/nunmollapp-dati-2026-11-04.json          # into user 1
    bun scripts/import-export.ts ~/Downloads/nunmollapp-dati-2026-11-04.json --user 2

  The target account must exist (create it from /accedi first). Its data is replaced: every table with
  a user_id is emptied for it and refilled from the file, keeping the original ids so plans, programs
  and sessions stay linked; all in one transaction, then the foreign keys are checked. Left out: Google
  links and push devices (they belong to production) and AI call counts (they would eat today's caps).
*/
import { eq, getTableColumns, getTableName, is } from 'drizzle-orm'
import { SQLiteTable, type SQLiteColumn } from 'drizzle-orm/sqlite-core'

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run with NODE_ENV=production: this script replaces an account’s data.')
  process.exit(1)
}

const [file, flag, value] = process.argv.slice(2)
if (!file) {
  console.error('Usage: bun scripts/import-export.ts <export.json> [--user <id>]')
  process.exit(1)
}
const target = flag === '--user' ? Number(value) : 1

const { db, sqlite } = await import('../src/server/db/client')
const schema = await import('../src/server/db/schema')

const SKIP = new Set(['users', 'sessions', 'invites', 'email_tokens', 'user_identities', 'push_subscriptions', 'ai_calls'])
type UserTable = SQLiteTable & { userId: SQLiteColumn }
const tables = new Map((Object.values(schema) as unknown[]).filter((t): t is UserTable => is(t, SQLiteTable) && 'userId' in t).map((t) => [getTableName(t), t]))

if (!db.select().from(schema.users).where(eq(schema.users.id, target)).get()) {
  console.error(`No local account with id ${target}: create it from /accedi first.`)
  process.exit(1)
}

const dump = JSON.parse(await Bun.file(file).text()) as { exportedAt: string; data: Record<string, Record<string, unknown>[]> }

// Dates come back from JSON as strings: turn them into Dates for the timestamp columns.
function revive(table: UserTable, row: Record<string, unknown>) {
  const out: Record<string, unknown> = { ...row, userId: target }
  for (const [key, col] of Object.entries(getTableColumns(table)))
    if (col.columnType === 'SQLiteTimestamp' && typeof out[key] === 'string') out[key] = new Date(out[key] as string)
  return out
}

const counts: Record<string, number> = {}
db.transaction((tx) => {
  sqlite.run('PRAGMA defer_foreign_keys = ON')
  for (const [name, t] of tables) if (!SKIP.has(name)) tx.delete(t).where(eq(t.userId, target)).run()
  for (const [name, rows] of Object.entries(dump.data)) {
    const t = tables.get(name)
    if (!t || SKIP.has(name) || !rows.length) continue
    for (const row of rows) tx.insert(t).values(revive(t, row)).run()
    counts[name] = rows.length
  }
})

const broken = sqlite.query('PRAGMA foreign_key_check').all()
console.log(`Imported the export of ${dump.exportedAt} into user ${target}:`)
for (const [name, n] of Object.entries(counts).sort()) console.log(`  ${name.padEnd(20)} ${n}`)
console.log(broken.length ? `Foreign keys: ${broken.length} broken references!` : 'Foreign keys: all fine.')
