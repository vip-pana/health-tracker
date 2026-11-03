import { api } from './api'

/*
  Rest-timer notifications through Web Push. On iPhone they work only in the app added to the Home
  screen (iOS 16.4+) and after the user allowed them with a tap. The rest timer asks the server to
  notify at its end when the app goes to background, and cancels when it comes back.
*/

const KEY = 'ht.push'

export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

export const pushEnabled = () => {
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

// Ask permission (must follow a tap), subscribe this device and register it on the server.
export async function enablePush(): Promise<'ok' | 'denied' | 'unsupported'> {
  if (!pushSupported()) return 'unsupported'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return 'denied'
  const reg = await navigator.serviceWorker.ready
  const { publicKey } = await (await api.push.key.$get()).json()
  const sub =
    (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) }))
  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
  await api.push.subscribe.$post({ json: { endpoint: json.endpoint, keys: json.keys } })
  localStorage.setItem(KEY, '1')
  return 'ok'
}

export function disablePush() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing stored.
  }
}

export const testPush = async () => (await api.push.test.$post()).json()

// keepalive: the request must leave even while the page is being hidden.
const keepalive = { init: { keepalive: true } }

export function scheduleTimerPush(tag: string, at: number, title: string, body: string) {
  if (!pushEnabled()) return
  api.push.timer.$post({ json: { tag, at: Math.round(at), title, body, url: location.pathname } }, keepalive).catch(() => {})
}

export function cancelTimerPush(tag: string) {
  if (!pushEnabled()) return
  api.push.timer[':tag'].$delete({ param: { tag } }, keepalive).catch(() => {})
}
