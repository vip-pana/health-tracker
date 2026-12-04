import { describe, expect, test } from 'bun:test'
import { beforeRepeat, chat } from '@/server/coach/llm'

process.env.REGOLO_API_KEY = 'test'

const loop =
  'Se vuoi cambiare l’esercizio Lat machine con un altro che puoi fare con i manubri, ti suggerisco di fare Rematore con manubrio (già previsto) o Pullover con manubrio (già fatto, ma possiamo variare).'

describe('a reply that loops', () => {
  test('ends before the first repeated sentence, also one with a few words added', () => {
    const text = `Ottima domanda. Il Pullover è già stato fatto.\n\n${loop}\n\nPer ora, ${loop.toLowerCase()}\n\n${loop}\n\n${loop}`
    expect(beforeRepeat(text)).toBe(`Ottima domanda. Il Pullover è già stato fatto.\n\n${loop}`)
  })

  test('short sentences may repeat, different sentences stay', () => {
    const text = 'Ok. Fai 3 serie da 12 ripetizioni con recupero di 90 secondi. Ok. Poi passa al rematore con manubrio, gomito vicino al fianco.'
    expect(beforeRepeat(text)).toBe(text)
  })

  test('streaming: the model is stopped once it repeats itself', async () => {
    let pulled = 0
    const events = [`Ottima domanda.\n\n`, `${loop}\n\n`, ...Array.from({ length: 50 }, () => `${loop}\n\n`)]
    const body = new ReadableStream<Uint8Array>({
      pull(ctrl) {
        const piece = events[pulled++]
        if (!piece) return ctrl.close()
        ctrl.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: piece } }] })}\n\n`))
      },
    })
    const fetchFn = (async () => new Response(body, { headers: { 'content-type': 'text/event-stream' } })) as unknown as typeof fetch
    let shown = ''
    const reply = await chat([{ role: 'user', content: 'x' }], { prose: true, fetchFn, onDelta: (t) => (shown += t) })
    expect(reply).toBe(`Ottima domanda.\n\n${loop}`)
    expect(pulled).toBeLessThan(6)
    expect(shown.split(loop).length - 1).toBeLessThanOrEqual(2)
  })
})
