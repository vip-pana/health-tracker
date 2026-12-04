import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { aiCalls, aiProposals, bodyWeights, coachChats, coachMessages, userProfile } from '@/server/db/schema'

process.env.REGOLO_API_KEY = 'test'

const req = (method: string, path: string, body?: unknown) =>
  app.request(`/api/coach${path}`, {
    method,
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  })

// Server-sent events of a reply, parsed.
const events = (text: string) =>
  text
    .trim()
    .split('\n\n')
    .map((block) => ({
      event: /^event: (.*)$/m.exec(block)?.[1],
      data: JSON.parse(/^data: (.*)$/m.exec(block)?.[1] ?? 'null') as unknown,
    }))

let sent: { messages: { role: string; content: string }[] }[] = []
let fetchSpy: ReturnType<typeof spyOn>

beforeEach(() => {
  sent = []
  db.insert(userProfile).values({ birthDate: '1990-01-01', sex: 'm', heightCm: 180 }).run()
  db.insert(bodyWeights).values({ date: '2026-10-30', weightKg: 80 }).run()
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    sent.push(JSON.parse(String(init?.body)) as (typeof sent)[number])
    return new Response(JSON.stringify({ choices: [{ message: { content: 'Ok.' } }] }))
  })
})

afterEach(() => {
  fetchSpy.mockRestore()
  for (const t of [coachMessages, coachChats, aiProposals, aiCalls, userProfile, bodyWeights]) db.delete(t).run()
})

type Summary = { id: number; title: string }

describe('coach chats', () => {
  test('a message without a conversation starts a new one; with its id it continues it, seeing only its history', async () => {
    const first = events(await (await req('POST', '/chat', { message: 'quante proteine?' })).text())
    expect(first[0]).toEqual({ event: 'chat', data: { id: expect.any(Number) } })
    const chatId = (first[0]!.data as { id: number }).id

    // Continuing: no new conversation, and the coach sees the earlier turn.
    const more = events(await (await req('POST', '/chat', { message: 'e a cena?', chatId })).text())
    expect(more.some((e) => e.event === 'chat')).toBe(false)
    expect(sent[1]!.messages.map((m) => m.content)).toContain('quante proteine?')

    // A new chat: its own conversation, without the other's history.
    const other = events(await (await req('POST', '/chat', { message: 'consigli per la corsa' })).text())
    const otherId = (other[0]!.data as { id: number }).id
    expect(otherId).not.toBe(chatId)
    expect(sent[2]!.messages.map((m) => m.content)).not.toContain('quante proteine?')

    const list = (await (await req('GET', '/chats')).json()) as Summary[]
    expect(list.map((c) => [c.id, c.title])).toEqual([
      [otherId, 'consigli per la corsa'],
      [chatId, 'quante proteine?'],
    ])
    const messages = (await (await req('GET', `/chat?chat=${chatId}`)).json()) as { content: string; chatId: number }[]
    expect(messages.map((m) => m.content)).toEqual(['quante proteine?', 'Ok.', 'e a cena?', 'Ok.'])
    // Without one, the most recent conversation.
    expect(((await (await req('GET', '/chat')).json()) as { chatId: number }[]).every((m) => m.chatId === otherId)).toBe(true)
  })

  test('a quick action without a conversation starts one; its messages carry the id', async () => {
    fetchSpy.mockImplementation(() => new Promise<Response>(() => {}))
    const res = await req('POST', '/chat/action', { action: 'scheda' })
    expect(res.status).toBe(202)
    const messages = (await res.json()) as { chatId: number }[]
    expect(messages.length).toBe(2)
    expect(new Set(messages.map((m) => m.chatId)).size).toBe(1)
    // The list says which drafts the coach made in that conversation.
    const list = (await (await req('GET', '/chats')).json()) as (Summary & { proposals: unknown[] })[]
    expect(list.map((c) => c.id)).toEqual([messages[0]!.chatId])
    expect(list[0]!.proposals).toEqual([{ id: expect.any(Number), kind: 'scheda', status: 'in_corso', origin: 'generazione' }])
  })

  test('deleting a conversation removes its messages and leaves the others', async () => {
    const a = (events(await (await req('POST', '/chat', { message: 'uno' })).text())[0]!.data as { id: number }).id
    const b = (events(await (await req('POST', '/chat', { message: 'due' })).text())[0]!.data as { id: number }).id
    // Renamed: its own title instead of the first question.
    expect((await req('PATCH', `/chats/${b}`, { title: '  Domande varie ' })).status).toBe(200)
    expect((await req('PATCH', `/chats/999999`, { title: 'x' })).status).toBe(404)
    expect((await req('PATCH', `/chats/${b}`, { title: '   ' })).status).toBe(400)
    expect(((await (await req('GET', '/chats')).json()) as Summary[]).find((c) => c.id === b)!.title).toBe('Domande varie')
    expect((await req('DELETE', `/chats/${a}`)).status).toBe(200)
    expect((await req('DELETE', `/chats/${a}`)).status).toBe(404)
    expect((await req('GET', `/chat?chat=${a}`)).status).toBe(404)
    expect(((await (await req('GET', '/chats')).json()) as Summary[]).map((c) => c.id)).toEqual([b])
    expect(
      db
        .select()
        .from(coachMessages)
        .all()
        .every((m) => m.chatId === b),
    ).toBe(true)
  })

  test('an unknown conversation is refused before anything is saved', async () => {
    expect((await req('POST', '/chat', { message: 'ciao', chatId: 999999 })).status).toBe(404)
    expect(db.select().from(coachMessages).all()).toHaveLength(0)
    expect(sent).toHaveLength(0)
  })
})
