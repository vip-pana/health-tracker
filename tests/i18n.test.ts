import { describe, expect, test } from 'bun:test'
import { Hono } from 'hono'
import { pickLocale } from '../src/shared/i18n'
import { locale, withLocale } from '../src/server/i18n'

describe('pickLocale', () => {
  test('first supported language of a header or a list', () => {
    expect(pickLocale('en-US,en;q=0.9,it;q=0.8')).toBe('en')
    expect(pickLocale('fr-FR,it;q=0.8,en;q=0.5')).toBe('it')
    expect(pickLocale(['de-DE', 'en-GB'])).toBe('en')
    expect(pickLocale('IT')).toBe('it')
  })

  test('none supported', () => {
    expect(pickLocale('fr,de')).toBeNull()
    expect(pickLocale('')).toBeNull()
    expect(pickLocale(undefined)).toBeNull()
  })
})

describe('request language', () => {
  const app = new Hono()
    .use((c, next) => withLocale(c.req.header('accept-language'), next))
    .get('/', async (c) => {
      // Still there after an await and inside a timer, like an email sent in the background.
      await Bun.sleep(1)
      const later = await new Promise((resolve) => setTimeout(() => resolve(locale()), 1))
      return c.json({ now: locale(), later })
    })

  test('follows Accept-Language, Italian when missing or unsupported', async () => {
    const get = async (lang?: string) => (await app.request('/', { headers: lang ? { 'accept-language': lang } : {} })).json()
    expect(await get('en')).toEqual({ now: 'en', later: 'en' })
    expect(await get('it-IT')).toEqual({ now: 'it', later: 'it' })
    expect(await get('fr')).toEqual({ now: 'it', later: 'it' })
    expect(await get()).toEqual({ now: 'it', later: 'it' })
  })
})
