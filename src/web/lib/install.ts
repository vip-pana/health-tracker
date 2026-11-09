import { isNative } from './native'

/*
  "Aggiungi alla Home": the web app works best installed (full screen from its own icon, and on iPhone
  Web Push, so reminders and the rest-timer notification, only arrive there). components/InstallApp.tsx
  shows the steps for this phone and browser once at launch, again every AGAIN_DAYS until it is installed,
  and always from Impostazioni. Where the browser offers its own install prompt (Chrome, Edge, Samsung
  Internet on Android and desktop) the sheet shows one button instead of the steps.
*/

type InstallPromptEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

// The browser fires it once, early: kept here (this module loads with the root layout) until used.
let deferred: InstallPromptEvent | null = null
if (typeof window !== 'undefined' && !isNative) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as InstallPromptEvent
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
  })
}

export const isInstalled = () =>
  isNative || matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

/**
 * Which instructions apply. iPhone browsers other than Safari (Chrome, Firefox, Edge, Brave) add to the Home
 * screen from their own Share button; apps' built-in browsers (Instagram, Facebook) cannot at all.
 */
export type InstallPlatform = 'iosSafari' | 'iosOther' | 'inApp' | 'android' | 'desktop'

export function installPlatform(): InstallPlatform {
  const ua = navigator.userAgent
  if (/FBAN|FBAV|Instagram|LinkedInApp|Line\//.test(ua)) return 'inApp'
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
  if (ios) return /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua) || 'brave' in navigator ? 'iosOther' : 'iosSafari'
  return /Android/.test(ua) ? 'android' : 'desktop'
}

/** The browser's own install dialog is available (Chromium browsers). */
export const canPromptInstall = () => deferred != null

/** Opens the browser's install dialog; true when the user accepted. */
export async function promptInstall() {
  const e = deferred
  if (!e) return false
  deferred = null
  await e.prompt()
  return (await e.userChoice).outcome === 'accepted'
}

const KEY = 'ht.install-hint'
const AGAIN_DAYS = 14

/** Show the sheet at launch: a phone, not installed, not shown in the last AGAIN_DAYS. */
export function installHintDue() {
  if (isInstalled() || installPlatform() === 'desktop') return false
  try {
    const last = Number(localStorage.getItem(KEY))
    return !last || Date.now() - last > AGAIN_DAYS * 86_400_000
  } catch {
    // Storage unavailable: better never than at every launch.
    return false
  }
}

export function postponeInstallHint() {
  try {
    localStorage.setItem(KEY, String(Date.now()))
  } catch {
    // Nothing to keep.
  }
}
