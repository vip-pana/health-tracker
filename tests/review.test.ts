import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { aiCalls, aiProposals, bodyWeights, coachMessages, diaryDays, diaryEntries, plans, userProfile } from '@/server/db/schema'
import { splitAction } from '@/server/coach/chat'
import { reviewFacts } from '@/server/coach/review'
import { profileSnapshot } from '@/server/profile'
import { addDays } from '@/shared/nutrition'

process.env.REGOLO_API_KEY = 'test'
const TODAY = '2026-11-01'

// Two weeks before `today`: weight moving by `perWeek` kg, and `kcal` eaten every day (null = nothing logged).
function seed(kcal: number | null, startKg: number, perWeek: number, today = TODAY) {
  for (let i = 1; i <= 14; i++) {
    const date = addDays(today, -i)
    if (kcal !== null) db.insert(diaryEntries).values({ date, mealSlot: 'pranzo', kind: 'quick', label: 'x', kcal, protein: 170 }).run()
    db.insert(bodyWeights)
      .values({ date, weightKg: startKg + (perWeek * (14 - i)) / 7 })
      .run()
  }
}
const eat = (kcal: number, today = TODAY) => {
  for (let i = 1; i <= 14; i++)
    db.insert(diaryEntries)
      .values({ date: addDays(today, -i), mealSlot: 'pranzo', kind: 'quick', label: 'x', kcal, protein: 170 })
      .run()
}

beforeEach(() => {
  db.insert(userProfile).values({ birthDate: '1990-01-01', sex: 'm', heightCm: 180, activityLevel: 'moderato', goal: 'dimagrire', rateKgPerWeek: 0.5 }).run()
})

afterEach(() => {
  for (const t of [coachMessages, aiProposals, aiCalls, diaryEntries, diaryDays, bodyWeights, userProfile, plans]) db.delete(t).run()
})

describe('weekly review facts', () => {
  test('on target but not losing: lowers the target, capped per review', () => {
    seed(null, 85, 0)
    const target = profileSnapshot(TODAY).targets!.kcalTarget
    eat(target)

    const f = reviewFacts(TODAY)
    expect(f.weeklyChangeKg).toBe(0)
    expect(f.expectedWeeklyChangeKg).toBe(-0.5)
    // 0.5 kg/week gap ≈ 550 kcal/day, capped at 200.
    expect(f.suggestedKcalTarget).toBe(target - 200)
    expect(f.observedTdee).toBe(target)
  })

  test('skipped meals: counted, and the note says whether the day caught up', () => {
    seed(null, 85, 0)
    for (const [i, kcal] of [
      [1, 1500],
      [2, 1500],
    ] as const) {
      const date = addDays(TODAY, -i)
      db.insert(diaryEntries).values({ date, mealSlot: 'pranzo', kind: 'quick', label: 'x', kcal, protein: 120 }).run()
      db.insert(diaryDays)
        .values({ date, kcalTarget: 2000, skippedSlots: ['colazione'] })
        .run()
    }
    const short = reviewFacts(TODAY)
    expect(short.lastWeek.skippedMeals).toEqual({ colazione: 2 })
    expect(short.lastWeek.daysWithSkip).toBe(2)
    expect(short.notes.some((n) => n.includes('non vengono recuperate'))).toBe(true)

    db.update(diaryEntries).set({ kcal: 1950 }).run()
    expect(reviewFacts(TODAY).notes.some((n) => n.includes('sono state recuperate'))).toBe(true)
  })

  test('poor adherence: no target change, says why', () => {
    seed(3500, 85, 0.3)
    const f = reviewFacts(TODAY)
    expect(f.suggestedKcalTarget).toBeNull()
    expect(f.notes.join()).toContain('Aderenza')
  })

  test('review drafts carry the adapted target and the facts', async () => {
    // The route uses the real clock.
    const today = new Date().toISOString().slice(0, 10)
    seed(null, 85, 0, today)
    const target = profileSnapshot().targets!.kcalTarget
    eat(target, today)

    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}', { status: 500 }))
    const res = await app.request('/api/coach/review', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kinds: ['piano_alimentare'] }),
    })
    expect(res.status).toBe(202)
    const [p] = (await res.json()) as { sent: { content: string }[] }[]
    fetchSpy.mockRestore()
    const prompt = p!.sent[1]!.content
    expect(prompt).toContain('REVIEW_FACTS')
    expect(prompt).toContain(`"kcalTarget":${target - 200}`)
  })
})

// The chat's server-sent events, parsed.
const events = (text: string) =>
  text
    .split('\n\n')
    .filter(Boolean)
    .map((block) => {
      const lines = block.split('\n')
      const event = lines
        .find((l) => l.startsWith('event:'))!
        .slice(6)
        .trim()
      return {
        event,
        data: JSON.parse(
          lines
            .find((l) => l.startsWith('data:'))!
            .slice(5)
            .trim(),
        ) as unknown,
      }
    })

describe('chat', () => {
  test('splitAction', () => {
    expect(splitAction('Ciao.\nAZIONE: {"kind": "scheda", "request": "niente squat"}')).toEqual({
      text: 'Ciao.',
      action: { kind: 'scheda', request: 'niente squat' },
    })
    expect(splitAction('Solo un **consiglio**.')).toEqual({ text: 'Solo un consiglio.', action: null })
    expect(splitAction('x\nAZIONE: {broken')).toMatchObject({ action: null })
  })

  test('a reply with an action only offers the draft; it starts on the user ok', async () => {
    seed(2000, 85, -0.5)
    let calls = 0
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => {
      calls++
      const content = calls === 1 ? 'Togliamo le spinte sopra la testa.\nAZIONE: {"kind":"scheda","request":"togliere lento avanti"}' : 'not json'
      return new Response(JSON.stringify({ choices: [{ message: { content } }] }))
    })
    const res = await app.request('/api/coach/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'mi fa male la spalla' }),
    })
    const done = events(await res.text()).find((e) => e.event === 'done')!
    expect((done.data as { content: string }).content).toBe('Togliamo le spinte sopra la testa.')
    type Msg = { id: number; role: string; kind: string; data: unknown; proposal: { kind: string; origin: string } | null }
    const all = (await (await app.request('/api/coach/chat')).json()) as Msg[]
    expect(all.map((m) => `${m.role}:${m.kind}`)).toEqual(['user:text', 'assistant:text', 'assistant:suggestion'])
    expect(all[2]!.data).toEqual({ kind: 'scheda', request: 'togliere lento avanti' })
    // Nothing is generated until the user says ok.
    expect(db.select().from(aiProposals).all()).toHaveLength(0)
    expect(calls).toBe(1)

    const ok = await app.request(`/api/coach/chat/${all[2]!.id}/accept`, { method: 'POST' })
    expect(ok.status).toBe(202)
    const after = (await ok.json()) as Msg[]
    expect(after.map((m) => `${m.role}:${m.kind}`)).toEqual(['user:text', 'assistant:text', 'assistant:proposal'])
    expect(after[2]!.proposal).toMatchObject({ kind: 'scheda', origin: 'chat' })
    // Accepting twice does not start a second draft: 429 while the first runs, 404 once it has become the
    // draft's card (which one depends on how fast the mocked draft fails).
    expect([404, 429]).toContain((await app.request(`/api/coach/chat/${all[2]!.id}/accept`, { method: 'POST' })).status)
    expect(db.select().from(aiProposals).all()).toHaveLength(1)
    await Bun.sleep(20)
    fetchSpy.mockRestore()
  })
})

describe('chat streaming', () => {
  test('the reply streams as the model writes it; the saved answer comes at the end', async () => {
    seed(2000, 85, -0.5)
    const pieces = ['Bevi ', "un po' d'acqua", ' prima.']
    const sse = pieces.map((p) => `data: ${JSON.stringify({ choices: [{ delta: { content: p } }] })}\n\n`).join('') + 'data: [DONE]\n\n'
    let sent: { stream?: boolean } = {}
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      sent = JSON.parse(String(init?.body)) as { stream?: boolean }
      return new Response(sse, { headers: { 'content-type': 'text/event-stream' } })
    })
    const res = await app.request('/api/coach/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'ho fame prima di cena' }),
    })
    const all = events(await res.text())
    fetchSpy.mockRestore()
    expect(sent.stream).toBe(true)
    expect(all.filter((e) => e.event === 'delta').map((e) => e.data)).toEqual(pieces)
    expect(all.at(-1)).toMatchObject({ event: 'done', data: { role: 'assistant', content: "Bevi un po' d'acqua prima." } })
  })

  test('a spoken message asks the coach for a short reply meant to be heard', async () => {
    seed(2000, 85, -0.5)
    const prompts: string[] = []
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      prompts.push((JSON.parse(String(init?.body)) as { messages: { content: string }[] }).messages[0]!.content)
      return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: 'Ok.' } }] }) + '\n\ndata: [DONE]\n\n', {
        headers: { 'content-type': 'text/event-stream' },
      })
    })
    for (const voice of [true, false])
      await (
        await app.request('/api/coach/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ message: 'ciao', voice }),
        })
      ).text()
    fetchSpy.mockRestore()
    expect(prompts[0]).toContain('read aloud')
    expect(prompts[1]).not.toContain('read aloud')
  })

  test('a provider error ends the stream with an error event', async () => {
    seed(2000, 85, -0.5)
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('down', { status: 503 }))
    const res = await app.request('/api/coach/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'ciao' }),
    })
    const all = events(await res.text())
    fetchSpy.mockRestore()
    // First the id of the conversation the message started (the message is saved), then the error.
    expect(all).toEqual([
      { event: 'chat', data: { id: expect.any(Number) } },
      { event: 'error', data: { error: expect.stringContaining('503') } },
    ])
  })
})

describe('chat quick actions', () => {
  test('weekly review: facts card, then a draft card for plan and program', async () => {
    seed(2000, 85, -0.5)
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => {}))
    const res = await app.request('/api/coach/chat/action', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'revisione', request: 'a cena ho sempre fame' }),
    })
    expect(res.status).toBe(202)
    type Msg = {
      role: string
      kind: string
      content: string
      data: { notes: string[] } | null
      proposal: { kind: string; status: string; origin: string } | null
    }
    const all = (await res.json()) as Msg[]
    expect(all.map((m) => `${m.role}:${m.kind}`)).toEqual(['user:action', 'assistant:review', 'assistant:proposal', 'assistant:proposal'])
    expect(all[0]!.content).toBe('Revisione settimanale: a cena ho sempre fame')
    expect(all[1]!.data!.notes.length).toBeGreaterThan(0)
    expect(all.slice(2).map((m) => m.proposal)).toEqual([
      expect.objectContaining({ kind: 'piano_alimentare', status: 'in_corso', origin: 'revisione' }),
      expect.objectContaining({ kind: 'scheda', status: 'in_corso', origin: 'revisione' }),
    ])
    // Quick actions are not chat messages: they do not use the chat quota.
    const { chatToday } = await import('@/server/coach/limits')
    expect(chatToday()).toBe(0)
    // While those run, a new action is refused.
    const again = await app.request('/api/coach/chat/action', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'scheda' }),
    })
    expect(again.status).toBe(429)
    fetchSpy.mockRestore()
  })
})
