import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createRouter } from '@tanstack/react-router'
import { registerSW } from 'virtual:pwa-register'
import { routeTree } from './routeTree.gen'
import { reloadOnStaleBuild } from './lib/stale-build'
import { transitionTypes } from './lib/section'
import { queryClient } from './lib/query'
// Fonts here and not in styles.css: bun fmt's Tailwind class sorter reads styles.css and cannot follow
// CSS imports from packages.
import '@fontsource/barlow-condensed/700.css'
import '@fontsource/barlow-condensed/800.css'
import '@fontsource/barlow-condensed/800-italic.css'
import '@fontsource-variable/inter'
import './styles.css'
import { applyTheme, watchSystemTheme } from './lib/theme'
import { t } from './lib/i18n'
import { startReminders } from './lib/reminders'
import { keepViewportSettled } from './lib/viewport'

applyTheme()
watchSystemTheme()
keepViewportSettled()

// New deploy: the service worker takes over and the page reloads on the new version.
registerSW({ immediate: true })
// A page still running an old build can ask for chunks that no longer exist: reload once.
window.addEventListener('vite:preloadError', (e) => {
  e.preventDefault()
  reloadOnStaleBuild()
})

const router = createRouter({
  routeTree,
  // Touching a link (touchstart, hover, focus) already loads the page's code and starts its data (the
  // route loaders call prefetch, lib/query.ts). The loaders do not wait, and the query cache decides
  // what is fresh: the router keeps no cache of its own.
  defaultPreload: 'intent',
  defaultPreloadStaleTime: 0,
  // Page changes animate (View Transitions; browsers without them just switch). See styles.css.
  defaultViewTransition: {
    types: ({ fromLocation, toLocation, pathChanged }) =>
      // Back/forward through history: the entry index goes down.
      transitionTypes(fromLocation?.pathname, toLocation.pathname, pathChanged, (toLocation.state.__TSR_index ?? 0) < (fromLocation?.state.__TSR_index ?? 0)),
  },
  defaultErrorComponent: ({ error }) => {
    if (reloadOnStaleBuild(error)) return null
    return (
      <div className="space-y-3 p-6">
        <h1>{t.app.crashed}</h1>
        <p className="text-sm text-neutral-500">{(error as Error).message}</p>
        <button type="button" className="rounded-full bg-accent-600 px-5 py-3 text-sm font-bold text-white uppercase" onClick={() => location.reload()}>
          {t.app.reload}
        </button>
      </div>
    )
  },
})

// iOS app: daily reminders as local notifications; tapping one opens its page.
startReminders((url) => void router.navigate({ to: url }))

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
