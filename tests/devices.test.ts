import { describe, expect, test } from 'bun:test'
import { eq } from 'drizzle-orm'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { sessions } from '@/server/db/schema'
import { deviceLabel } from '@/server/auth/device'
import { loginWithCode, outbox, settle, signUpFriend } from './helpers'

const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iphoneApp: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  iphoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  windowsEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
}

const as = (token: string, path: string, init: RequestInit = {}) =>
  app.request(`/api${path}`, { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` } })

type Session = { id: number; device: string | null; current: boolean; createdAt: string; lastUsedAt: string }
const list = async (token: string) => (await (await as(token, '/auth/sessions')).json()) as Session[]

describe('device names', () => {
  test('system and browser from the User-Agent; the iOS app is "App"', () => {
    expect(deviceLabel(UA.iphoneSafari)).toBe('iPhone · Safari')
    expect(deviceLabel(UA.iphoneApp)).toBe('iPhone · App')
    expect(deviceLabel(UA.iphoneChrome)).toBe('iPhone · Chrome')
    expect(deviceLabel(UA.macSafari)).toBe('Mac · Safari')
    expect(deviceLabel(UA.macChrome)).toBe('Mac · Chrome')
    expect(deviceLabel(UA.windowsEdge)).toBe('Windows · Edge')
    expect(deviceLabel(UA.androidChrome)).toBe('Android · Chrome')
    expect(deviceLabel(UA.linuxFirefox)).toBe('Linux · Firefox')
    expect(deviceLabel('curl/8.7.1')).toBeNull()
    expect(deviceLabel(undefined)).toBeNull()
  })
})

describe('Dispositivi', () => {
  test('lists where you are signed in, this one marked, with no tokens', async () => {
    await signUpFriend('elenco@example.com', { 'user-agent': UA.iphoneApp })
    const mac = (await loginWithCode('elenco@example.com', { 'user-agent': UA.macSafari }))!
    const sessionsSeen = await list(mac)
    expect(sessionsSeen).toHaveLength(2)
    expect(sessionsSeen.map((s) => s.device).sort()).toEqual(['Mac · Safari', 'iPhone · App'])
    expect(sessionsSeen.find((s) => s.current)?.device).toBe('Mac · Safari')
    expect(JSON.stringify(sessionsSeen)).not.toContain('token')
  })

  test('sign out one other device; not this one, not someone else’s', async () => {
    await signUpFriend('esci@example.com')
    const phone = (await loginWithCode('esci@example.com', { 'user-agent': UA.iphoneSafari }))!
    const laptop = (await loginWithCode('esci@example.com', { 'user-agent': UA.windowsEdge }))!
    const sessionsSeen = await list(laptop)
    const phoneId = sessionsSeen.find((s) => s.device === 'iPhone · Safari')!.id
    const laptopId = sessionsSeen.find((s) => s.current)!.id

    // Another account cannot end it: a session of someone else behaves like a missing one.
    const stranger = (await signUpFriend('estraneo@example.com')).token
    expect((await as(stranger, `/auth/sessions/${phoneId}`, { method: 'DELETE' })).status).toBe(404)
    expect((await as(phone, '/auth/me')).status).toBe(200)

    // This one signs out with "Esci", not from the list.
    expect((await as(laptop, `/auth/sessions/${laptopId}`, { method: 'DELETE' })).status).toBe(404)

    expect(await (await as(laptop, `/auth/sessions/${phoneId}`, { method: 'DELETE' })).json()).toEqual({ ok: true })
    expect((await as(phone, '/auth/me')).status).toBe(401)
    expect((await as(laptop, '/auth/me')).status).toBe(200)
    expect((await list(laptop)).map((s) => s.id)).not.toContain(phoneId)
  })

  test('a session from before devices were recorded gets its name at the next request', async () => {
    const token = (await signUpFriend('vecchia-sessione@example.com')).token
    const hash = new Bun.CryptoHasher('sha256').update(token).digest('hex')
    expect(db.select().from(sessions).where(eq(sessions.tokenHash, hash)).get()?.device).toBeNull()
    await as(token, '/auth/me', { headers: { 'user-agent': UA.androidChrome } })
    expect(db.select().from(sessions).where(eq(sessions.tokenHash, hash)).get()?.device).toBe('Android · Chrome')
  })

  test('the export lists the devices, without tokens', async () => {
    const token = (await signUpFriend('export-dispositivi@example.com', { 'user-agent': UA.macChrome })).token
    const body = (await (await as(token, '/auth/export')).json()) as { data: { sessions: Record<string, unknown>[] } }
    expect(body.data.sessions).toEqual([expect.objectContaining({ device: 'Mac · Chrome' })])
    expect(Object.keys(body.data.sessions[0]!)).not.toContain('tokenHash')
  })
})

describe('new sign-in email', () => {
  test('every sign-in to an existing account sends one, with the device; signing up does not', async () => {
    await signUpFriend('avviso@example.com')
    await settle()
    expect(outbox.filter((e) => e.to === 'avviso@example.com').map((e) => e.subject)).toEqual([expect.stringMatching(/codice per iscriverti/)])

    await loginWithCode('avviso@example.com', { 'user-agent': UA.windowsEdge })
    await settle()
    const notice = outbox.findLast((e) => e.to === 'avviso@example.com')!
    expect(notice.subject).toBe('Nuovo accesso al tuo account NunMollapp')
    expect(notice.text).toContain('Windows · Edge')
    expect(notice.text).toContain('con il codice via email')
    expect(notice.text).toContain('Impostazioni → Account → Dispositivi')
  })

  test('in the language of the request, and with an unknown device when it cannot be told', async () => {
    await signUpFriend('notice-en@example.com')
    await loginWithCode('notice-en@example.com', { 'accept-language': 'en-GB,en;q=0.9' })
    await settle()
    const notice = outbox.findLast((e) => e.to === 'notice-en@example.com')!
    expect(notice.subject).toBe('New sign-in to your NunMollapp account')
    expect(notice.text).toContain('Unknown device')
  })
})
