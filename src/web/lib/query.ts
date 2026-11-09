import { QueryClient, type FetchQueryOptions, type QueryKey } from '@tanstack/react-query'

/*
  The app's one query cache. Data counts as fresh for 30 s: going back to a tab, or the router's preload
  (lib/query + route loaders) followed by the real visit, reuses it instead of asking again. Changes made
  here invalidate what they touch, so the 30 s only matter for changes made elsewhere (another device).
*/
export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } })

/*
  For route loaders: start fetching a page's data as soon as the user touches its link (preload on
  intent), without making the navigation wait for it. The page shows its loading state if it is not
  back yet; errors surface there too.
*/
export function prefetch<T, K extends QueryKey>(query: FetchQueryOptions<T, Error, T, K>) {
  void queryClient.prefetchQuery(query)
}
