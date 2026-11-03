import { KeepAwake } from '@capacitor-community/keep-awake'
import { isNative } from './native'

// Keep the screen on (during a session): Screen Wake Lock in the browser, the keep-awake plugin in the app.

type Lock = { release: () => Promise<void> }

/** Asks to keep the screen on; returns the function that lets it sleep again. */
export function keepAwake(): () => void {
  if (isNative) {
    KeepAwake.keepAwake().catch(() => {})
    return () => void KeepAwake.allowSleep().catch(() => {})
  }
  let lock: Lock | null = null
  let released = false
  const wake = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Lock> } }).wakeLock
  wake
    ?.request('screen')
    .then((l) => {
      if (released) void l.release().catch(() => {})
      else lock = l
    })
    .catch(() => {})
  return () => {
    released = true
    lock?.release().catch(() => {})
  }
}
