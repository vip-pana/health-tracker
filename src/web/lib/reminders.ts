import { LocalNotifications } from '@capacitor/local-notifications'
import { api, unwrap } from './api'
import { isNative } from './native'
import { queryClient } from './query'
import { sessionToken } from './session'

/*
  Daily reminders in the iOS app, which has no Web Push (SPEC "Notifiche"): the phone schedules them
  itself as local notifications, from the server's list of the next 7 days (GET
  /api/push/reminders/upcoming, already without what is done). The list is asked again whenever it may
  have changed: at start, when the app comes back to the foreground, and after every change the app
  makes (any successful mutation: a weigh-in, a meal, a session, the reminder settings). What is done
  from another device while the app stays closed is only seen at the next opening.
  The PWA does not use this: there the server sends them as Web Push (server/reminders.ts).
*/

// Their own range of notification ids (the rest timer's are hashes of its tag, lib/push.ts): the whole
// range is replaced on every sync. iOS keeps at most 64 pending; 4 kinds × 7 days stay well below.
const FIRST_ID = 2_000_000_000
const MAX = 40

export type ReminderPermission = 'ok' | 'denied'

/** Asks for the notifications permission (after a tap, from Impostazioni). */
export async function allowReminders(): Promise<ReminderPermission> {
  const { display } = await LocalNotifications.requestPermissions()
  return display === 'granted' ? 'ok' : 'denied'
}

async function sync() {
  const granted = (await LocalNotifications.checkPermissions()).display === 'granted'
  // Signed out or no permission: none. Server unreachable: keep what is scheduled (the throw stops here).
  const upcoming = granted && sessionToken() ? (await unwrap(await api.push.reminders.upcoming.$get())).slice(0, MAX) : []
  const { notifications } = await LocalNotifications.getPending()
  const old = notifications.filter((n) => n.id >= FIRST_ID && n.id < FIRST_ID + MAX)
  if (old.length) await LocalNotifications.cancel({ notifications: old.map((n) => ({ id: n.id })) })
  if (!upcoming.length) return
  await LocalNotifications.schedule({
    notifications: upcoming.map((r, i) => ({
      id: FIRST_ID + i,
      title: r.title,
      body: r.body,
      schedule: { at: new Date(r.at), allowWhileIdle: true },
      extra: { url: r.url },
    })),
  })
}

// One sync at a time, a moment after the last change (a meal logged is several mutations in a row).
let timer: ReturnType<typeof setTimeout> | undefined
let running: Promise<void> | null = null
function later() {
  clearTimeout(timer)
  timer = setTimeout(() => {
    running = (running ?? Promise.resolve())
      .then(sync)
      .catch(() => {})
      .finally(() => (running = null))
  }, 1500)
}

/** Native app only: keeps the reminders scheduled, and opens the right page when one is tapped. */
export function startReminders(open: (url: string) => void) {
  if (!isNative) return
  later()
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && later())
  queryClient.getMutationCache().subscribe((e) => {
    if (e.type === 'updated' && e.action.type === 'success') later()
  })
  void LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
    const url = (notification.extra as { url?: unknown } | undefined)?.url
    if (typeof url === 'string' && url.startsWith('/')) open(url)
  })
}
