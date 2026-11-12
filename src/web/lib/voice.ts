import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { useEffect, useState } from 'react'
import { locale } from './i18n'
import { isNative } from './native'

/*
  Talking to the coach: speech to text and text to speech, both on the phone (`Voice`,
  ios/App/App/VoicePlugin.swift; no audio leaves the device, no cost). iOS app only: in browsers the
  Web Speech API may send the audio to Google or Apple, so the PWA has no microphone (SPEC §9.4).
  An app installed before the plugin existed loads the new pages too: `available` fails there and the
  microphone stays hidden.
*/

interface VoicePlugin {
  available(options: { lang: string }): Promise<{ available: boolean }>
  start(options: { lang: string }): Promise<void>
  stop(): Promise<void>
  speak(options: { text: string; lang: string }): Promise<void>
  stopSpeaking(): Promise<void>
  addListener(event: 'partial' | 'result', fn: (e: { text: string }) => void): Promise<PluginListenerHandle>
  addListener(event: 'spoken', fn: () => void): Promise<PluginListenerHandle>
}
const Voice = registerPlugin<VoicePlugin>('Voice')

const lang = locale === 'en' ? 'en-US' : 'it-IT'

let support: Promise<boolean> | undefined
const checkSupport = () =>
  (support ??= isNative
    ? Voice.available({ lang })
        .then((r) => r.available)
        .catch(() => false)
    : Promise.resolve(false))

/** True when this device can talk to the coach (iOS app with on-device recognition for the language). */
export function useVoiceAvailable() {
  const [ok, setOk] = useState(false)
  useEffect(() => {
    let alive = true
    void checkSupport().then((v) => alive && setOk(v))
    return () => {
      alive = false
    }
  }, [])
  return ok
}

/**
 * Listens until the user pauses (or `stopListening()`), calling `onPartial` with the text so far.
 * Resolves with the final text (empty when nothing was heard); rejects when permission is denied.
 */
export async function listen(onPartial: (text: string) => void) {
  await Voice.stopSpeaking().catch(() => {})
  const handles: PluginListenerHandle[] = []
  const done = new Promise<string>((resolve) => {
    void Voice.addListener('partial', (e) => onPartial(e.text)).then((h) => handles.push(h))
    void Voice.addListener('result', (e) => resolve(e.text.trim())).then((h) => handles.push(h))
  })
  try {
    await Voice.start({ lang })
    return await done
  } finally {
    for (const h of handles) void h.remove()
  }
}

export const stopListening = () => Voice.stop().catch(() => {})

/**
 * Reads a reply aloud while it streams in: `feed` gets the whole text so far and speaks each sentence as
 * soon as it is complete; `end` speaks what is left. `onDone` runs when everything has been said
 * (or `stop` silenced it).
 */
export function createSpeaker(onDone: () => void) {
  let said = 0
  // The reply is still arriving / something is queued in the synthesizer.
  let pending = true
  let speaking = false
  let finished = false
  const handle = Voice.addListener('spoken', () => {
    speaking = false
    // Only once the whole reply has arrived: the queue can run dry between two sentences.
    if (!pending) finish()
  })
  const say = (text: string) => {
    const clean = forSpeech(text)
    if (!clean) return
    speaking = true
    Voice.speak({ text: clean, lang }).catch(() => {
      speaking = false
      if (!pending) finish()
    })
  }
  const finish = () => {
    if (finished) return
    finished = true
    void handle.then((h) => h.remove())
    onDone()
  }
  return {
    feed(text: string) {
      // Up to the last sentence end followed by a space or a new line.
      const m = /[\s\S]*[.!?…:;](?=\s)|[\s\S]*\n/.exec(text.slice(said))
      if (!m) return
      say(text.slice(said, said + m[0].length))
      said += m[0].length
    },
    end(text: string) {
      pending = false
      const rest = text.slice(said)
      said = text.length
      say(rest)
      if (!speaking) finish()
    },
    stop() {
      pending = false
      void Voice.stopSpeaking().catch(() => {})
      finish()
    },
  }
}

// What the voice should not read: list dashes, Markdown emphasis, arrows and the like.
const forSpeech = (text: string) =>
  text
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/[*#_→•]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
