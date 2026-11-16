import { QueryClient, type FetchQueryOptions, type QueryKey } from '@tanstack/react-query'
import { KEEP_MS, persistCache, restoreCache } from './persist'

/*
  The app's one query cache. Data counts as fresh for 30 s: going back to a tab, or the router's preload
  (lib/query + route loaders) followed by the real visit, reuses it instead of asking again. Changes made
  here invalidate what they touch, so the 30 s only matter for changes made elsewhere (another device).
  Training, the profile and the account are also kept on the device (lib/persist.ts), for the gym with
  no connection: they stay in memory for a day instead of 5 minutes, so the saved copy keeps them.
*/
export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } })
for (const key of [['training'], ['profile'], ['auth', 'me']]) queryClient.setQueryDefaults(key, { gcTime: KEEP_MS })
restoreCache(queryClient)
persistCache(queryClient)

/*
  For route loaders: start fetching a page's data as soon as the user touches its link (preload on
  intent), without making the navigation wait for it. The page shows its loading state if it is not
  back yet; errors surface there too.
*/
export function prefetch<T, K extends QueryKey>(query: FetchQueryOptions<T, Error, T, K>) {
  void queryClient.prefetchQuery(query)
}
