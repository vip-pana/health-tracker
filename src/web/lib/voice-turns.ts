import { useEffect, useRef, useState } from 'react'
import { createSpeaker, listen, stopListening, useVoiceAvailable } from './voice'

// A coach message being sent whose reply streams in (`partial`): the main chat's and the workout's.
type StreamingSend = {
  isPending: boolean
  partial: string
  mutate: (v: { message: string; voice?: boolean }, opts: { onSuccess: (reply: string) => void; onError: () => void }) => void
}

// The reply while it is written: without the "AZIONE: {...}" line (the workout coach's "CAMBI: [...]") the
// server turns into a card (also while only its first letters have arrived) and without Markdown emphasis.
export function streaming(text: string) {
  return text
    .replace(/\n?\s*(AZIONE|CAMBI):[\s\S]*$/, '')
    .replace(/\n\s*(A(Z(I(O(N(E)?)?)?)?)?|C(A(M(B(I)?)?)?)?)$/, '')
    .replace(/\*\*/g, '')
    .trim()
}

// The voice side of the chat (iOS app only): listening, and reading the coach's spoken replies aloud.
export function useVoiceTurns(send: StreamingSend) {
  const available = useVoiceAvailable()
  const [listening, setListening] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [denied, setDenied] = useState(false)
  const speaker = useRef<ReturnType<typeof createSpeaker> | null>(null)

  const silence = () => {
    speaker.current?.stop()
    speaker.current = null
  }

  // Each new piece of a spoken reply: complete sentences are queued on the synthesizer right away.
  useEffect(() => {
    if (send.isPending) speaker.current?.feed(streaming(send.partial))
  }, [send.partial, send.isPending])

  // Leaving the chat stops the microphone and the voice.
  useEffect(
    () => () => {
      void stopListening()
      speaker.current?.stop()
    },
    [],
  )

  return {
    available,
    listening,
    speaking,
    denied,
    silence,
    async listen(onPartial: (text: string) => void) {
      silence()
      setDenied(false)
      setListening(true)
      try {
        return await listen(onPartial)
      } catch (e) {
        // Permission refused (any other failure just leaves the box as it was).
        setDenied((e as { code?: string }).code === 'denied')
        return ''
      } finally {
        setListening(false)
      }
    },
    ask(message: string) {
      silence()
      const s = createSpeaker(() => {
        if (speaker.current === s) speaker.current = null
        setSpeaking(false)
      })
      speaker.current = s
      setSpeaking(true)
      send.mutate({ message, voice: true }, { onSuccess: (reply) => s.end(streaming(reply)), onError: () => s.stop() })
    },
  }
}
