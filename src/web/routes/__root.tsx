import { Link, Navigate, Outlet, createRootRoute, useNavigate, useRouterState } from '@tanstack/react-router'
import { useEffect, type ComponentType } from 'react'
import { ONBOARDING_SKIPPED, useProfile } from '@/web/lib/profile'
import { SECTION_HOME, isAreaNeutral, lastSection, rememberSection, sectionOf, type Section } from '@/web/lib/section'
import { IconChat, IconChart, IconCart, IconList, IconPlan, IconRuler, IconSettings, IconTarget, IconToday, IconTrend, IconUser } from '@/web/components/icons'
import { ConfirmHost } from '@/web/components/Confirm'
import { sessionToken } from '@/web/lib/session'
import { ConsentGate } from '@/web/components/ConsentGate'

type NavItem = { to: string; label: string; Icon: ComponentType<{ className?: string }>; exact?: boolean }

const NAV: Record<Section, NavItem[]> = {
  alimentazione: [
    { to: '/alimentazione', label: 'Oggi', Icon: IconToday, exact: true },
    { to: '/piano', label: 'Piano', Icon: IconPlan },
    { to: '/spesa', label: 'Spesa', Icon: IconCart },
    { to: '/storico', label: 'Storico', Icon: IconChart },
  ],
  progressi: [
    { to: '/progressi', label: 'Andamento', Icon: IconTarget, exact: true },
    { to: '/progressi/misure', label: 'Misure', Icon: IconRuler },
    { to: '/profilo', label: 'Profilo', Icon: IconUser },
  ],
  allenamento: [
    { to: '/allenamento', label: 'Oggi', Icon: IconToday, exact: true },
    { to: '/allenamento/schede', label: 'Schede', Icon: IconList },
    { to: '/allenamento/progressi', label: 'Statistiche', Icon: IconTrend },
  ],
}

// Left to right: what you eat, where you are heading, how you train.
const SECTIONS: { value: Section; label: string }[] = [
  { value: 'alimentazione', label: 'Alimentazione' },
  { value: 'progressi', label: 'Progressi' },
  { value: 'allenamento', label: 'Allenamento' },
]

// Signed out: only the login and invite pages, alone on the screen; anything else goes to the login.
function Layout() {
  const path = useRouterState({ select: (s) => s.location.pathname })
  const open = path === '/accedi' || ['/accedi/', '/invito/', '/reimposta/', '/verifica/'].some((p) => path.startsWith(p)) || path === '/privacy'
  if (open)
    return (
      <div data-section="progressi">
        <Outlet />
      </div>
    )
  if (!sessionToken()) return <Navigate to="/accedi" replace />
  return (
    <ConsentGate>
      <AppLayout />
    </ConsentGate>
  )
}

function AppLayout() {
  const path = useRouterState({ select: (s) => s.location.pathname })
  const navigate = useNavigate()
  const neutral = isAreaNeutral(path)
  const section = neutral ? lastSection() : sectionOf(path)
  const profile = useProfile()

  useEffect(() => {
    if (!neutral) rememberSection(section)
  }, [section, neutral])

  // First run: no profile yet → guided setup, unless the user chose to skip it.
  useEffect(() => {
    if (!profile.data || profile.data.profile || path === '/benvenuto') return
    let skipped = false
    try {
      skipped = localStorage.getItem(ONBOARDING_SKIPPED) === '1'
    } catch {
      // Storage unavailable: offer the wizard.
    }
    if (!skipped) navigate({ to: '/benvenuto' })
  }, [profile.data, path, navigate])

  // Full-screen pages (the coach chat, a live workout) draw their own bars: no area tabs, no bottom nav.
  if (path === '/coach/chat' || path.startsWith('/allenamento/sessione/') || path.startsWith('/allenamento/fatica/'))
    return (
      <div data-section={section} className="bg-white text-neutral-900">
        <Outlet />
        <ConfirmHost />
      </div>
    )

  return (
    <div data-section={section} className="mx-auto flex min-h-dvh max-w-xl flex-col overflow-x-clip bg-white text-neutral-900">
      <header className="sticky top-0 z-20 bg-white/85 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <div className="flex flex-1 rounded-full bg-neutral-100 p-1">
            {SECTIONS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                // Each tab wears its own area's color.
                data-section={value}
                onClick={() => navigate({ to: SECTION_HOME[value] })}
                className={
                  value === section
                    ? 'flex-1 rounded-full bg-accent-600 py-2.5 text-[11px] font-bold tracking-wide text-white uppercase'
                    : 'flex-1 rounded-full py-2.5 text-[11px] font-semibold tracking-wide text-neutral-500 uppercase'
                }
              >
                {label}
              </button>
            ))}
          </div>
          <Link
            to="/impostazioni"
            aria-label="Impostazioni"
            className={
              path === '/impostazioni'
                ? 'flex size-10 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-neutral-50'
                : 'flex size-10 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-500'
            }
          >
            <IconSettings className="size-5" />
          </Link>
        </div>
      </header>

      <main className="flex-1 p-4 pb-28">
        <Outlet />
        <ConfirmHost />
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-neutral-100 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
        <ul className="mx-auto flex max-w-xl">
          {NAV[section].map(({ to, label, Icon, exact }) => (
            <li key={to} className="flex-1">
              <Link
                to={to}
                className="flex flex-col items-center gap-1 pt-2.5 pb-2 text-[10px] font-semibold tracking-wider uppercase"
                activeProps={{ className: 'text-accent-600' }}
                inactiveProps={{ className: 'text-neutral-500' }}
                activeOptions={{ exact: exact ?? false }}
              >
                <Icon className="size-6" />
                {label}
              </Link>
            </li>
          ))}
          {/* The coach chat, always one thumb away: a raised bubble at the right end of the bar. */}
          <li className="flex w-20 shrink-0 justify-center">
            <Link
              to="/coach/chat"
              aria-label="Chiedi al coach"
              className="-mt-5 flex size-14 items-center justify-center rounded-full bg-accent-600 text-white shadow-lg ring-4 ring-white transition active:scale-95"
            >
              <IconChat className="size-7" />
            </Link>
          </li>
        </ul>
      </nav>
    </div>
  )
}

export const Route = createRootRoute({ component: Layout })
