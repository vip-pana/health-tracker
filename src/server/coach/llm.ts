import { coachText } from './texts'

// Chat completions against Regolo (EU, zero data retention; OpenAI-compatible), for the AI coach.
// Two models: COACH_MODEL for the quick calls (chat, review, meal estimates, reading photos of a program:
// it must accept images), COACH_PLAN_MODEL for drafts (meal plans, programs, a trainer's program import;
// defaults to COACH_MODEL). Both qwen3.5-122b since the 2026-12-01 benchmark (SPEC §9.3).

// A message is text, or (to a model that sees images) text and images as data: URLs.
type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string | Part[] }

export const coachConfig = () => ({
  baseUrl: process.env.REGOLO_BASE_URL ?? 'https://api.regolo.ai/v1',
  apiKey: process.env.REGOLO_API_KEY ?? '',
  model: process.env.COACH_MODEL || 'qwen3.5-122b',
  planModel: process.env.COACH_PLAN_MODEL || process.env.COACH_MODEL || 'qwen3.5-122b',
})

export const isCoachEnabled = () => coachConfig().apiKey !== ''

export class CoachError extends Error {}

type ChatOptions = {
  model?: string
  maxTokens?: number
  thinking?: boolean
  timeoutMs?: number
  fetchFn?: typeof fetch
  // Streams the reply: called with each piece of text as the model writes it. The full text is still returned.
  onDelta?: (text: string) => void
  // A reply in words for the person (chat), not JSON: discourage repeating and stop a reply that loops.
  prose?: boolean
}

export async function chat(messages: ChatMessage[], opts: ChatOptions = {}) {
  const timeoutMs = opts.timeoutMs ?? 300_000
  try {
    return await request(messages, opts, AbortSignal.timeout(timeoutMs))
  } catch (e) {
    // The signal also covers reading the body, so a reply that stalls halfway is cut too.
    if ((e as Error).name === 'TimeoutError' || (e as Error).name === 'AbortError')
      throw new CoachError(coachText().errors.timeout(Math.round(timeoutMs / 1000)))
    throw e
  }
}

async function request(messages: ChatMessage[], opts: ChatOptions, signal: AbortSignal) {
  const { baseUrl, apiKey, model } = coachConfig()
  const res = await (opts.fetchFn ?? fetch)(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: opts.model ?? model,
      temperature: 0.4,
      // Prose only: in JSON the same keys and values come back on purpose.
      ...(opts.prose && { presence_penalty: 1 }),
      max_tokens: opts.maxTokens ?? 8000,
      // Honoured by Qwen/GLM templates, ignored by the others. Off unless asked: with it on, drafts used up
      // their whole token budget reasoning (SPEC §9.3, 2026-12-01).
      chat_template_kwargs: { enable_thinking: opts.thinking ?? false },
      stream: !!opts.onDelta,
      messages,
    }),
    signal,
  })
  if (!res.ok) {
    // Error bodies can be HTML pages: keep only a short plain-text hint for the user.
    const hint = (await res.text())
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120)
    throw new CoachError(coachText().errors.status(res.status, hint))
  }
  const streamed = opts.onDelta && res.body && res.headers.get('content-type')?.includes('text/event-stream')
  const content = streamed ? await readStream(res.body!, opts.onDelta!, !!opts.prose) : await whole(res)
  // Some models leak their reasoning inline.
  const text = content.replace(/<think>[\s\S]*?<\/think>/g, '')
  return (opts.prose ? beforeRepeat(text) : text).trim()
}

async function whole(res: Response) {
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[] }
  return body.choices?.[0]?.message?.content ?? ''
}

// OpenAI-style server-sent events: "data: {choices:[{delta:{content}}]}" lines, then "data: [DONE]".
// `prose`: stops reading (and so the model writing) as soon as the reply starts saying something again.
async function readStream(body: ReadableStream<Uint8Array>, onDelta: (text: string) => void, prose: boolean) {
  const decoder = new TextDecoder()
  let buffer = ''
  let content = ''
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      const data = line.startsWith('data:') ? line.slice(5).trim() : ''
      if (!data || data === '[DONE]') continue
      try {
        const piece = (JSON.parse(data) as { choices?: { delta?: { content?: string | null } }[] }).choices?.[0]?.delta?.content
        if (piece) {
          content += piece
          onDelta(piece)
        }
      } catch {
        // A keep-alive or a malformed event: skip it.
      }
    }
    // Leaving the loop cancels the body: the connection closes and the model stops writing.
    if (prose && beforeRepeat(content, true).length < content.length) break
  }
  return content
}

/*
  A model can fall into a loop, writing the same paragraph again and again until it runs out of tokens
  ("Se vuoi cambiare l'esercizio…" twelve times). The reply ends where it starts repeating: at the first
  sentence of some length that is already there, or that only adds a few words to one already there
  ("Per ora, se vuoi…"). Short sentences ("Ok.", "Tocca Applica.") may repeat. `streaming`: the last
  sentence may still be half written, so it is left alone until it ends.
*/
const MIN_REPEAT = 40
export function beforeRepeat(text: string, streaming = false) {
  const seen: string[] = []
  // Sentences: up to a full stop, question or exclamation mark followed by a space, or to the end of a line.
  for (const m of text.matchAll(/[^.!?\n]+(?:[.!?]+(?=\s|$)|\n|$)/g)) {
    if (streaming && m.index + m[0].length === text.length && !/[.!?\n]$/.test(m[0])) break
    const norm = m[0]
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
    if (norm.length < MIN_REPEAT) continue
    if (seen.some((s) => s.includes(norm) || norm.includes(s))) return text.slice(0, m.index).trimEnd()
    seen.push(norm)
  }
  return text
}

// First top-level JSON object in a reply (models sometimes wrap it in prose or code fences).
export function extractJson(text: string): unknown {
  const start = text.indexOf('{')
  if (start < 0) throw new CoachError(coachText().errors.noJson)
  let depth = 0
  let inString = false
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (inString) {
      if (ch === '\\') i++
      else if (ch === '"') inString = false
    } else if (ch === '"') inString = true
    else if (ch === '{') depth++
    else if (ch === '}' && --depth === 0) {
      try {
        return JSON.parse(text.slice(start, i + 1))
      } catch {
        throw new CoachError(coachText().errors.badJson)
      }
    }
  }
  throw new CoachError(coachText().errors.incompleteJson)
}
