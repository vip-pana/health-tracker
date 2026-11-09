import { QueryClient, type FetchQueryOptions, type Query, type QueryKey } from '@tanstack/react-query'
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client'
import { CACHE_KEY, sessionToken } from './session'

const DAY = 24 * 60 * 60 * 1000

/*
  The app's one query cache. Data counts as fresh for 30 s: going back to a tab, or the router's preload
  (route loaders) followed by the real visit, reuses it instead of asking again. Changes made here
  invalidate what they touch, so the 30 s only matter for changes made elsewhere (another device).
  gcTime matches the saved copy's lifetime (below): a query dropped from memory is dropped from it too.
*/
export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, gcTime: DAY } } })

/*
  For route loaders: start fetching a page's data as soon as the user touches its link (preload on
  intent), without making the navigation wait for it. The page shows its loading state if it is not
  back yet; errors surface there too.
*/
export function prefetch<T, K extends QueryKey>(query: FetchQueryOptions<T, Error, T, K>) {
  void queryClient.prefetchQuery(query)
}

/*
  A copy of the cache in localStorage, so the app opens on the last data it showed and refreshes it in
  the background instead of waiting for the server. Per account: written only while signed in, removed
  with the session (forgetSession, lib/session.ts). Dropped after a day and with every new build (the
  shape of the data may have changed).
*/
const storage = {
  getItem: (key: string) => localStorage.getItem(key),
  setItem: (key: string, value: string) => {
    if (!sessionToken()) return
    try {
      localStorage.setItem(key, value)
    } catch {
      // Full or unavailable: the app just loads from the server next time.
    }
  },
  removeItem: (key: string) => localStorage.removeItem(key),
}

// Not saved: searches (many, short-lived) and the login/invite pages' checks.
const SKIP = [['foods'], ['training', 'exercises'], ['auth', 'status'], ['auth', 'invite'], ['auth', 'invites']]
const skipped = (key: QueryKey) => SKIP.some((prefix) => prefix.every((part, i) => key[i] === part))

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister: createAsyncStoragePersister({ storage, key: CACHE_KEY }),
  maxAge: DAY,
  buster: __BUILD_TIME__,
  dehydrateOptions: { shouldDehydrateQuery: (q: Query) => q.state.status === 'success' && !skipped(q.queryKey) },
}

/*
  Once the saved copy is back: everything in it is older than 30 s, so pages refetch as they mount.
  The account (`['auth', 'me']`, fresh forever) is refetched too: it says whether consent is needed.
*/
export const afterRestore = () => queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
