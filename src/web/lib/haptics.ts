import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { isNative } from './native'

// Vibration feedback, unless switched off in Impostazioni (per device).
const KEY = 'ht.haptics.off'

export function hapticsOn() {
  try {
    return localStorage.getItem(KEY) !== '1'
  } catch {
    return true
  }
}

export function setHaptics(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? '0' : '1')
  } catch {
    // Storage unavailable: the choice lasts for this page only.
  }
}

// Web: navigator.vibrate (Android browsers; iPhone Safari has none). Native: a strong tap for each
// "on" step of the pattern (iOS cannot vibrate for a given duration).
export function buzz(pattern: number | number[]) {
  if (!hapticsOn()) return
  if (!isNative) {
    navigator.vibrate?.(pattern)
    return
  }
  const steps = typeof pattern === 'number' ? [pattern] : pattern
  let at = 0
  steps.forEach((ms, i) => {
    if (i % 2 === 0) setTimeout(() => void Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {}), at)
    at += ms
  })
}
