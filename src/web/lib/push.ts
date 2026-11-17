import { LocalNotifications } from '@capacitor/local-notifications'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType } from 'hono/client'
import { api, unwrap } from './api'
import { isNative } from './native'
import { t } from './i18n'

/*
  Rest-timer notifications. When the app goes to background the rest timer asks for a notification at
  its end, and cancels it when the app comes back.
  - PWA: Web Push from the server. On iPhone only in the app added to the Home screen (iOS 16.4+).
  - Native app: a local notification scheduled on the phone (no server, survives a server restart).
  Both need the user's ok, asked after a tap.
*/

const KEY = 'ht.push'

export const pushSupported = () =>
  isNative || (typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)

const stored = () => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

// Native: the stored choice (the permission is checked when scheduling; revoking it just drops the notification).
export const pushEnabled = () => {
  if (isNative) return stored()
  if (!pushSupported() || Notification.permission !== 'granted') return false
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

const b64ToBytes = (b64: string) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (ch) => ch.charCodeAt(0))
}

type PushResult = 'ok' | 'denied' | 'unsupported'

// Ask permission (must follow a tap), subscribe this device and register it on the server.
export async function enablePush(): Promise<PushResult> {
  if (isNative) {
    const { display } = await LocalNotifications.requestPermissions()
    if (display !== 'granted') return 'denied'
    localStorage.setItem(KEY, '1')
    return 'ok'
  }
  const r = await subscribeDevice()
  if (r === 'ok') localStorage.setItem(KEY, '1')
  return r
}

/*
  Web Push on this device without switching on the rest-timer notification: what the daily reminders
  need. They come from the server, so not in the iOS app (no Web Push there): only the PWA.
*/
export async function subscribeDevice(): Promise<PushResult> {
  if (isNative || !pushSupported()) return 'unsupported'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return 'denied'
  const reg = await navigator.serviceWorker.ready
  const { publicKey } = await (await api.push.key.$get()).json()
  const sub =
    (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) }))
  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
  await unwrap(await api.push.subscribe.$post({ json: { endpoint: json.endpoint, keys: json.keys } }))
  return 'ok'
}

export type ReminderConfig = InferRequestType<typeof api.push.reminders.$put>['json']

// Not refetched on focus: the permission prompt sends the app to the background and back, and a refetch
// landing before the save would flip the switch back for a moment. Saving sets the cache (below).
export const useReminders = () =>
  useQuery({ queryKey: ['reminders'], queryFn: async () => unwrap(await api.push.reminders.$get()), refetchOnWindowFocus: false })

export function useSaveReminders() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (json: ReminderConfig) => unwrap(await api.push.reminders.$put({ json })),
    onSuccess: (data) => qc.setQueryData(['reminders'], data),
  })
}

export function disablePush() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing stored.
  }
}

// Local notifications need a numeric id: the same tag always gives the same one, so cancel finds it.
const idOf = (tag: string) => [...tag].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7) & 0x7fffffff

export async function testPush() {
  if (!isNative) return (await api.push.test.$post()).json()
  await LocalNotifications.schedule({
    notifications: [{ id: idOf('test'), title: 'NunMollapp', body: t.shell.testPush, schedule: { at: new Date(Date.now() + 1500) } }],
  })
}

// keepalive: the request must leave even while the page is being hidden.
const keepalive = { init: { keepalive: true } }

export function scheduleTimerPush(tag: string, at: number, title: string, body: string) {
  if (!pushEnabled()) return
  if (isNative) {
    LocalNotifications.schedule({ notifications: [{ id: idOf(tag), title, body, schedule: { at: new Date(at), allowWhileIdle: true } }] }).catch(() => {})
    return
  }
  api.push.timer.$post({ json: { tag, at: Math.round(at), title, body, url: location.pathname } }, keepalive).catch(() => {})
}

export function cancelTimerPush(tag: string) {
  if (!pushEnabled()) return
  if (isNative) {
    LocalNotifications.cancel({ notifications: [{ id: idOf(tag) }] }).catch(() => {})
    return
  }
  api.push.timer[':tag'].$delete({ param: { tag } }, keepalive).catch(() => {})
}
