// The languages of the app. Italian is the original one: a request that names neither falls back to it.
export const LOCALES = ['it', 'en'] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'it'

// Tag for Intl (dates, numbers). English is en-GB: day before month, 24-hour clock, Monday first.
export const intlTag = (l: Locale) => (l === 'en' ? 'en-GB' : 'it-IT')

/**
 * The first supported language in a list of BCP 47 tags (navigator.languages) or an Accept-Language
 * header ("en-US,en;q=0.9,it;q=0.8"); null when none is supported. Header weights are not sorted:
 * browsers list languages in order of preference already.
 */
export function pickLocale(tags: readonly string[] | string | null | undefined): Locale | null {
  const list = typeof tags === 'string' ? tags.split(',') : (tags ?? [])
  for (const tag of list) {
    const base = tag.split(';')[0]!.trim().toLowerCase().split('-')[0]
    const found = LOCALES.find((l) => l === base)
    if (found) return found
  }
  return null
}
