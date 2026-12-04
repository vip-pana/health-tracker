import { Link, Navigate, Outlet, createRootRoute, useNavigate, useRouterState } from '@tanstack/react-router'
import { useEffect, useState, type ComponentType } from 'react'
import { ONBOARDING_SKIPPED, useProfile } from '@/web/lib/profile'
import { SECTION_HOME, isAreaNeutral, isFullScreen, lastSection, rememberSection, sectionOf, type Section } from '@/web/lib/section'
import { IconChat, IconChart, IconList, IconPlan, IconRuler, IconSettings, IconTarget, IconToday, IconTrend, IconUser } from '@/web/components/icons'
import { ConfirmHost } from '@/web/components/Confirm'
import { sessionToken } from '@/web/lib/session'
import { ConsentGate } from '@/web/components/ConsentGate'
import { WhatsNew } from '@/web/components/WhatsNew'
import { InstallSheet } from '@/web/components/InstallApp'
import { installHintDue, postponeInstallHint } from '@/web/lib/install'
import { t } from '@/web/lib/i18n'
import { useOfflineReady } from '@/web/lib/training'

// `also`: other paths that light this item up (the shopping list lives under Piano).
type NavItem = { to: string; label: string; Icon: ComponentType<{ className?: string }>; exact?: boolean; also?: string[] }

const NAV: Record<Section, NavItem[]> = {
  alimentazione: [
    { to: '/alimentazione', label: t.shell.nav.today, Icon: IconToday, exact: true },
    { to: '/piano', label: t.shell.nav.plan, Icon: IconPlan, also: ['/spesa'] },
    { to: '/storico', label: t.shell.nav.history, Icon: IconChart },
  ],
  progressi: [
    { to: '/progressi', label: t.shell.nav.trend, Icon: IconTarget, exact: true },
    { to: '/progressi/misure', label: t.shell.nav.measures, Icon: IconRuler },
    { to: '/profilo', label: t.shell.nav.profile, Icon: IconUser },
  ],
  allenamento: [
    { to: '/allenamento', label: t.shell.nav.today, Icon: IconToday, exact: true },
    { to: '/allenamento/schede', label: t.shell.nav.programs, Icon: IconList },
    { to: '/allenamento/progressi', label: t.shell.nav.stats, Icon: IconTrend },
  ],
}

// Left to right: what you eat, where you are heading, how you train.
const SECTIONS: { value: Section; label: string }[] = (['alimentazione', 'progressi', 'allenamento'] as const).map((value) => ({
  value,
  label: t.shell.sections[value],
}))

// Signed out: only the login and invite pages, alone on the screen; anything else goes to the login.
function Layout() {
  const path = useRouterState({ select: (s) => s.location.pathname })
  const open = path === '/accedi' || ['/accedi/', '/invito/', '/entra/'].some((p) => path.startsWith(p)) || path === '/privacy'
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

// At launch, in the browser, "Aggiungi alla Home" first (the reminders in "Novità" need it on iPhone), then "Novità".
function OpeningSheets() {
  const [install, setInstall] = useState(installHintDue)
  if (!install) return <WhatsNew />
  return (
    <InstallSheet
      onClose={() => {
        postponeInstallHint()
        setInstall(false)
      }}
    />
  )
}

function AppLayout() {
  const path = useRouterState({ select: (s) => s.location.pathname })
  const navigate = useNavigate()
  const neutral = isAreaNeutral(path)
  const section = neutral ? lastSection() : sectionOf(path)
  const profile = useProfile()
  // The workout also runs with no connection (gyms often have none): keep what it needs on the phone.
  useOfflineReady()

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
  if (isFullScreen(path))
    return (
      <div data-section={section} className="bg-white text-neutral-900">
        <Outlet />
        <ConfirmHost />
      </div>
    )

  return (
    <div data-section={section} className="mx-auto flex min-h-dvh max-w-xl flex-col overflow-x-clip bg-white area-glow text-neutral-900">
      {/*
        Opaque, with the same halo as the page (aligned at the top), fading out at its bottom edge: a page
        that scrolls slides under it. The area tabs are the glass.
      */}
      <header className="sticky top-0 z-20 bg-white area-glow [mask-image:linear-gradient(to_bottom,#000_calc(100%-0.75rem),transparent)] px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 [view-transition-name:app-header]">
        <div className="flex items-center gap-2">
          <div className="relative flex flex-1 rounded-full p-1 glass">
            {/*
              One highlight that slides to the area's tab and takes its color (the accent changes with
              data-section on the root). The header shows live during page transitions (styles.css), so the
              slide is seen; tabs are equal, so a third of the inner width per step.
            */}
            <span
              aria-hidden
              className="absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-full bg-accent-600 transition-[translate,background-color] duration-[380ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
              style={{
                translate: `${
                  Math.max(
                    0,
                    SECTIONS.findIndex((s) => s.value === section),
                  ) * 100
                }% 0`,
              }}
            />
            {SECTIONS.map(({ value, label }) => (
              <Link
                key={value}
                to={SECTION_HOME[value]}
                aria-current={value === section ? 'page' : undefined}
                className={`hit flex-1 rounded-full py-2.5 text-center text-[11px] font-bold tracking-wide uppercase transition-colors duration-300 ${value === section ? 'text-white' : 'text-neutral-600 active:scale-95'}`}
              >
                {label}
              </Link>
            ))}
          </div>
        </div>
      </header>

      <main className="flex-1 p-4 pb-28">
        <Outlet />
        <ConfirmHost />
        {/* Not over the guided setup, and only once the profile exists (a brand-new account goes there first). */}
        {profile.data?.profile && path !== '/benvenuto' && <OpeningSheets />}
      </main>

      {/*
        Anchored to the top and as tall as the whole screen (100lvh), not to bottom: 0. iOS (the PWA) at times
        takes the viewport as shorter than the screen, and a bar at its bottom then floats well above the edge.
      */}
      <nav className="pointer-events-none fixed inset-x-0 top-0 z-20 flex h-lvh flex-col justify-end px-3 pb-[max(0.75rem,calc(env(safe-area-inset-bottom)-0.5rem))]">
        {/*
          A floating glass pill (taps around it reach the page). The area's three pages, the coach in the middle
          (a raised bubble, one thumb away from both hands) and Opzioni (Impostazioni) last:
          Oggi · Piano · ◎ · Storico · Opzioni.
        */}
        <ul className="pointer-events-auto mx-auto flex w-full max-w-[34.5rem] rounded-full px-1 glass-bar [view-transition-name:app-nav]">
          {NAV[section].slice(0, 2).map((item) => (
            <NavLink key={item.to} item={item} path={path} />
          ))}
          <li className="flex w-20 shrink-0 justify-center">
            <Link
              to="/coach/chat"
              aria-label={t.shell.nav.askCoach}
              className="-mt-4 flex size-14 items-center justify-center rounded-full bg-accent-600 text-white accent-glow transition active:scale-95"
            >
              <IconChat className="size-7" />
            </Link>
          </li>
          {NAV[section].slice(2).map((item) => (
            <NavLink key={item.to} item={item} path={path} />
          ))}
          {/* "Opzioni": "Impostazioni" does not fit five items on a 375 pt screen; the page keeps its full title. */}
          <NavLink item={{ to: '/impostazioni', label: t.shell.nav.settings, Icon: IconSettings, exact: true }} path={path} />
        </ul>
      </nav>
    </div>
  )
}

export const Route = createRootRoute({ component: Layout })

// One item of the bottom bar: accent when the page (or one of its `also` paths) is open.
function NavLink({ item: { to, label, Icon, exact, also }, path }: { item: NavItem; path: string }) {
  const on = (exact ? path === to : path === to || path.startsWith(`${to}/`)) || !!also?.some((p) => path === p || path.startsWith(`${p}/`))
  return (
    <li className="min-w-0 flex-1">
      <Link
        to={to}
        className={`flex flex-col items-center gap-1 pt-2.5 pb-2 text-[11px] font-semibold uppercase transition active:scale-90 ${on ? 'text-accent-600' : 'text-neutral-600'}`}
      >
        <Icon className="size-6" />
        <span className="max-w-full truncate">{label}</span>
      </Link>
    </li>
  )
}
