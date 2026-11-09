// The app's three areas. The current one comes from the path; Coach and Profilo live in Progressi.
export type Section = 'alimentazione' | 'progressi' | 'allenamento'

export const SECTION_HOME: Record<Section, '/alimentazione' | '/progressi' | '/allenamento'> = {
  alimentazione: '/alimentazione',
  progressi: '/progressi',
  allenamento: '/allenamento',
}

const under = (path: string, prefixes: string[]) => prefixes.some((p) => path === p || path.startsWith(`${p}/`))

// The coach (chat and drafts) and Impostazioni are reachable from every area and keep the area they were opened from.
export const isAreaNeutral = (path: string) => path === '/coach' || path.startsWith('/coach/') || path === '/impostazioni'

export function sectionOf(path: string): Section {
  if (under(path, ['/allenamento'])) return 'allenamento'
  if (under(path, ['/progressi', '/profilo', '/benvenuto'])) return 'progressi'
  return 'alimentazione'
}

const ORDER: Section[] = ['alimentazione', 'progressi', 'allenamento']

/*
  View-transition types for a page change (router defaultViewTransition, CSS in styles.css): moving to
  another area slides the page towards it ('area-next' / 'area-prev', the order of the area tabs);
  anything else is a plain cross-fade. Changing only the search (e.g. the day on Oggi) animates nothing.
*/
export function transitionTypes(from: string | undefined, to: string, pathChanged: boolean): string[] | false {
  if (!pathChanged) return false
  if (!from || isAreaNeutral(from) || isAreaNeutral(to)) return ['page']
  const step = ORDER.indexOf(sectionOf(to)) - ORDER.indexOf(sectionOf(from))
  return [step > 0 ? 'area-next' : step < 0 ? 'area-prev' : 'page']
}

const KEY = 'section'

// The app reopens on the last area used; the very first time on Progressi.
export function lastSection(): Section {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'alimentazione' || v === 'allenamento' || v === 'progressi' ? v : 'progressi'
  } catch {
    return 'progressi'
  }
}

export function rememberSection(s: Section) {
  try {
    localStorage.setItem(KEY, s)
  } catch {
    // Private mode: the app just opens on Progressi next time.
  }
}
