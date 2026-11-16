import { dehydrate, hydrate, type DehydratedState, type Query, type QueryClient } from '@tanstack/react-query'
import { sessionToken } from './session'

/*
  The query cache, kept on the device so the app opens with its data when there is no connection (a
  gym with no signal): training (program, today, the sessions, the offline pack), the profile and the
  account. Only these: the rest of the app needs the server anyway. Written a moment after every
  change and when the page goes to the background; forgotten with the session (lib/session.ts).
*/
export const CACHE_KEY = 'ht.cache'
const MAX_AGE = 14 * 24 * 3600_000
// Past sessions are kept a few days (enough to reopen a recent one); open ones always.
const SESSION_AGE = 3 * 24 * 3600_000

const kept = (q: Query) => {
  const [a, b] = q.queryKey as unknown[]
  if (q.state.status !== 'success') return false
  if (a === 'profile' || (a === 'auth' && b === 'me')) return true
  if (a !== 'training' || b === 'stats') return false
  if (b !== 'session') return true
  const view = q.state.data as { session: { finishedAt: string | null } } | undefined
  return !view?.session.finishedAt || Date.now() - q.state.dataUpdatedAt < SESSION_AGE
}

/** Long enough that a cached page survives a morning in another area of the app. */
export const KEEP_MS = 24 * 3600_000

export function restoreCache(qc: QueryClient) {
  if (!sessionToken()) return
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as { at: number; state: DehydratedState } | null
    if (saved && Date.now() - saved.at < MAX_AGE) hydrate(qc, saved.state)
  } catch {
    // Unreadable: start empty, the server fills it again.
  }
}

export function saveCache(qc: QueryClient) {
  if (!sessionToken()) return
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), state: dehydrate(qc, { shouldDehydrateQuery: kept }) }))
  } catch {
    // Storage full or unavailable: the previous copy stays.
  }
}

export function persistCache(qc: QueryClient) {
  let timer: ReturnType<typeof setTimeout> | undefined
  qc.getQueryCache().subscribe((e) => {
    if (e.type !== 'updated' && e.type !== 'removed') return
    clearTimeout(timer)
    timer = setTimeout(() => saveCache(qc), 1000)
  })
  // iOS may close the app any time once it is in the background: save before.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveCache(qc)
  })
  window.addEventListener('pagehide', () => saveCache(qc))
}
