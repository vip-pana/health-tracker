/*
  The signed-in session on this device: the token from /api/auth (login, sign-up, setup), sent by
  lib/api.ts as "Authorization: Bearer". Kept in localStorage, like the app's other per-device settings.
*/
const KEY = 'ht.session'

export function sessionToken(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function saveSession(token: string) {
  localStorage.setItem(KEY, token)
}

// Per-account things this device remembers: forgotten with the session, so the next account starts clean.
// `ht.cache` is the saved query cache (lib/persist.ts). Workouts logged offline and not sent yet
// (`ht.outbox`, lib/offline.ts) stay: they know their account and wait for it to sign in again.
const PER_ACCOUNT = ['onboarding-skipped', 'section', 'ht.cache']

export function forgetSession() {
  try {
    localStorage.removeItem(KEY)
    for (const k of PER_ACCOUNT) localStorage.removeItem(k)
    for (const k of Object.keys(localStorage)) if (k.startsWith('ht.rest.') || k.startsWith('ht.spesa')) localStorage.removeItem(k)
  } catch {
    // Storage unavailable: nothing was kept.
  }
}
