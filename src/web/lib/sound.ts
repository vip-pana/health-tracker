import { registerPlugin } from '@capacitor/core'
import { isNative } from './native'

// Timer beeps. In the iOS app they play natively (`TimerSound`, ios/App/App/TimerSoundPlugin.swift):
// music from other apps gets quieter while they play and the silent switch does not mute them.
// Elsewhere they are synthesized with Web Audio (no files to cache); browsers (iOS above all) only let
// audio start from a user gesture: call `unlockAudio()` in the tap that starts a timer. There, Safari
// is asked to treat them as short sounds that lower other audio (Audio Session API, where supported);
// the silent switch still mutes them.

const MUTED_KEY = 'ht.sound.muted'

interface TimerSoundPlugin {
  beep(options: { freq: number; seconds: number; volume: number }): Promise<void>
}
const TimerSound = registerPlugin<TimerSoundPlugin>('TimerSound')
// Off once a call fails: an app installed before the plugin existed loads the new pages too.
let nativeBeeps = isNative

let ctx: AudioContext | null = null

export function isMuted() {
  try {
    return localStorage.getItem(MUTED_KEY) === '1'
  } catch {
    return false
  }
}

export function setMuted(muted: boolean) {
  try {
    localStorage.setItem(MUTED_KEY, muted ? '1' : '0')
  } catch {
    // Storage unavailable: the choice lasts for this page only.
  }
}

// Also inside the app: Web Audio is the fallback when the native plugin is missing.
export function unlockAudio() {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return
  ctx ??= new AC()
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  // A silent blip actually unlocks output on iOS.
  webTone(0, 0.01, 0)
}

// Safari 16.4+: `transient` = short sounds that lower other audio while they play.
interface AudioSession {
  type: string
}
const audioSession = (navigator as unknown as { audioSession?: AudioSession }).audioSession
let sessionReset: ReturnType<typeof setTimeout> | undefined

function duckOthers(seconds: number) {
  if (!audioSession) return
  try {
    audioSession.type = 'transient'
  } catch {
    return
  }
  clearTimeout(sessionReset)
  sessionReset = setTimeout(() => {
    try {
      audioSession.type = 'auto'
    } catch {
      // Nothing to undo.
    }
  }, seconds * 1000)
}

function tone(freq: number, seconds: number, volume: number) {
  if (nativeBeeps) {
    TimerSound.beep({ freq, seconds, volume }).catch(() => {
      nativeBeeps = false
    })
    return
  }
  // Kept a moment past the beep, so the countdown (one beep a second) stays above the music.
  duckOthers(seconds + 1.5)
  webTone(freq, seconds, volume)
}

function webTone(freq: number, seconds: number, volume: number) {
  if (!ctx) return
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  const t = ctx.currentTime
  const gain = ctx.createGain()
  // Quick attack and decay: a clean "bip", no clicks.
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(volume, t + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds)
  gain.connect(ctx.destination)
  // The fundamental plus a soft octave: carries over music better than a plain sine.
  for (const [mult, level] of [
    [1, 0.8],
    [2, 0.2],
  ] as const) {
    const osc = ctx.createOscillator()
    const mix = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = (freq || 440) * mult
    mix.gain.value = level
    osc.connect(mix).connect(gain)
    osc.start(t)
    osc.stop(t + seconds + 0.02)
  }
}

// One of the last seconds (3, 2, 1).
export function tick() {
  if (!isMuted()) tone(880, 0.15, 0.8)
}

// Time's up / go: longer and higher.
export function go() {
  if (!isMuted()) tone(1320, 0.5, 0.9)
}
