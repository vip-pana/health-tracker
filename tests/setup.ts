// Runs before any test file imports the DB client: never touch the real database.
process.env.DB_PATH = ':memory:'
// Server functions called directly by tests (not through a request) run as user 1. Production never sets it.
process.env.HT_TEST_USER = '1'

// Every app.request() is signed in as user 1, unless the test passes its own "authorization" header
// (an empty one = signed out), so route tests don't each have to log in.
const { app } = await import('@/server/app')
const { db } = await import('@/server/db/client')
const { sessions, users } = await import('@/server/db/schema')
db.insert(users).values({ id: 1, email: 'owner@test.local', passwordHash: 'x', isAdmin: true }).onConflictDoNothing().run()
const TOKEN = 'test-owner-token'
db.insert(sessions)
  .values({ userId: 1, tokenHash: new Bun.CryptoHasher('sha256').update(TOKEN).digest('hex'), expiresAt: new Date(Date.now() + 864e5) })
  .run()

const request = app.request.bind(app)
app.request = ((input: string | Request | URL, init?: RequestInit, ...rest: unknown[]) => {
  const headers = new Headers(init?.headers)
  if (!headers.has('authorization')) headers.set('authorization', `Bearer ${TOKEN}`)
  return (request as (...a: unknown[]) => Response | Promise<Response>)(input, { ...init, headers }, ...rest)
}) as typeof app.request
