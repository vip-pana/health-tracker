/*
  Keep the screen on (during a session). Screen Wake Lock in the browser; the native app will swap the
  implementation here (a keep-awake plugin) without touching the pages.
*/

type Lock = { release: () => Promise<void> }

/** Asks to keep the screen on; returns the function that lets it sleep again. */
export function keepAwake(): () => void {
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
