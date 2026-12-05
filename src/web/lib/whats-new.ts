import { t } from './i18n'

/*
  "Novità": the sheet shown once when the app opens after a release with a new feature
  (components/WhatsNew.tsx). Add an entry at the end and its texts under whatsNew.items in both
  dictionaries: a title and one or two lines (no wall of text), an action only with `to`. What was last seen is a device preference, like the theme: a second phone shows it again.
  A device that never saw any (new install, first run after this shipped) gets only the newest entry.
*/
export type NewsId = keyof typeof t.whatsNew.items

// Oldest first. `to`: only for a feature that needs you to do something (turn reminders on); the rest you
// meet by using the app, so the entry is just two lines with no button.
export const NEWS: { id: NewsId; to?: '/impostazioni' }[] = [
  { id: 'reminders', to: '/impostazioni' },
  { id: 'trainerProgram' },
  { id: 'moreExercises' },
  { id: 'pyramids' },
  { id: 'supersets' },
  { id: 'cleanerSession' },
  { id: 'cleanerToday' },
  { id: 'plansList' },
  { id: 'whenToChange' },
  { id: 'nutritionInsights' },
  { id: 'dietitianPlan' },
  { id: 'changeEmail' },
  { id: 'devices' },
  { id: 'glass' },
  { id: 'andamento' },
  { id: 'chats' },
  { id: 'chatMeals' },
  { id: 'coachToday' },
  { id: 'coachActions' },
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
