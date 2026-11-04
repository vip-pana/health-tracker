import { AsyncLocalStorage } from 'node:async_hooks'

/*
  Whose request this is. The auth middleware runs each /api request inside asUser(); everything it
  calls, however deep (profileSnapshot(), the coach context, a draft generated in the background,
  a push timer), reads the id with uid(). The context follows awaits, promises and timers started
  from the request, so background work keeps the user who started it.
*/
const store = new AsyncLocalStorage<{ userId: number }>()

export const asUser = <T>(userId: number, fn: () => T): T => store.run({ userId }, fn)

/** The signed-in user. Throws outside a request: a bug, never a reason to fall back to user 1. */
export function uid(): number {
  const ctx = store.getStore()
  if (ctx) return ctx.userId
  // Only tests/setup.ts sets this, so tests can call server functions directly. Ignored in production,
  // where a stray line in .env must never make background work run as some user.
  if (process.env.HT_TEST_USER && process.env.NODE_ENV !== 'production') return Number(process.env.HT_TEST_USER)
  throw new Error('uid() called outside a signed-in request')
}
