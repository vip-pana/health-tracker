import { AsyncLocalStorage } from 'node:async_hooks'
import { DEFAULT_LOCALE, pickLocale, type Locale } from '../shared/i18n'

/*
  The language of the request: the web app sends the one chosen in Impostazioni as Accept-Language
  (lib/api.ts). Like uid(), it follows awaits and timers, so emails, push messages and coach replies
  started by a request use the language of whoever made it.
*/
const store = new AsyncLocalStorage<Locale>()

export const withLocale = <T>(header: string | undefined, fn: () => T): T => store.run(pickLocale(header) ?? DEFAULT_LOCALE, fn)

export const locale = (): Locale => store.getStore() ?? DEFAULT_LOCALE
