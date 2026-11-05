import { intlTag, pickLocale, type Locale } from '@/shared/i18n'
import { en } from '@/web/i18n/en'
import { it, type Messages } from '@/web/i18n/it'

/*
  Language of the app on this device, chosen in Impostazioni like the theme: Italian, English, or the
  system's (English when the system's is neither). Fixed for the life of the page: changing it reloads,
  so `t` and the Intl formatters below can be plain constants, also at module level.
*/
export type LanguageMode = Locale | 'auto'

const KEY = 'ht.lang'

export function languageMode(): LanguageMode {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'it' || v === 'en' ? v : 'auto'
  } catch {
    return 'auto'
  }
}

const resolve = (mode: LanguageMode): Locale => (mode === 'auto' ? (pickLocale(navigator.languages) ?? 'en') : mode)

export const locale: Locale = resolve(languageMode())
/** The texts in the current language. */
export const t: Messages = locale === 'en' ? en : it
/** Tag for toLocaleString() and Intl formatters. */
export const intl = intlTag(locale)

document.documentElement.lang = locale

export function setLanguageMode(mode: LanguageMode) {
  try {
    localStorage.setItem(KEY, mode)
  } catch {
    // Storage unavailable: nothing to keep, and nothing changes on this page.
    return
  }
  if (resolve(mode) !== locale) location.reload()
}
