import { t } from './i18n'

/*
  "Novità": the sheet shown once when the app opens after a release with a new feature
  (components/WhatsNew.tsx). Add an entry at the end and its texts under whatsNew.items in both
  dictionaries. What was last seen is a device preference, like the theme: a second phone shows it again.
  A device that never saw any (new install, first run after this shipped) gets only the newest entry.
*/
export type NewsId = keyof typeof t.whatsNew.items

// Oldest first. `to`: the page its button opens.
export const NEWS: {
  id: NewsId
  to: '/impostazioni' | '/allenamento/schede/importa' | '/allenamento/schede' | '/allenamento' | '/alimentazione' | '/piano' | '/storico'
}[] = [
  { id: 'reminders', to: '/impostazioni' },
  { id: 'trainerProgram', to: '/allenamento/schede/importa' },
  { id: 'moreExercises', to: '/allenamento/schede' },
  { id: 'pyramids', to: '/allenamento/schede' },
  { id: 'supersets', to: '/allenamento/schede' },
  { id: 'cleanerSession', to: '/allenamento' },
  { id: 'cleanerToday', to: '/alimentazione' },
  { id: 'plansList', to: '/piano' },
  { id: 'whenToChange', to: '/allenamento/schede' },
  { id: 'nutritionInsights', to: '/storico' },
]

const KEY = 'ht.news-seen'

export function unseenNews() {
  let seen: string | null = null
  try {
    seen = localStorage.getItem(KEY)
  } catch {
    // Storage unavailable: show nothing rather than the same sheet at every launch.
    return []
  }
  const i = NEWS.findIndex((n) => n.id === seen)
  return seen && i >= 0 ? NEWS.slice(i + 1) : NEWS.slice(-1)
}

export function markNewsSeen() {
  const last = NEWS.at(-1)
  try {
    if (last) localStorage.setItem(KEY, last.id)
  } catch {
    // Nothing to keep.
  }
}
