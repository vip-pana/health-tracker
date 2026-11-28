import { afterEach, describe, expect, test } from 'bun:test'
import { eq } from 'drizzle-orm'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { coachMessages, exercises, trainingPrograms, userProfile, workoutSessions } from '@/server/db/schema'
import { sendSessionMessage, splitSwaps } from '@/server/coach/session'
import { sendMessage } from '@/server/coach/chat'

process.env.REGOLO_API_KEY = 'test'

const req = (method: string, path: string, body?: unknown) =>
  app.request(`/api${path}`, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
const json = async <T>(r: Response | Promise<Response>) => (await (await r).json()) as T
const exId = (name: string) => db.select().from(exercises).where(eq(exercises.name, name)).get()!.id

// The model's reply, and what it was sent.
function fakeModel(content: string) {
  const sent: { messages: { role: string; content: string }[] }[] = []
  const fetchFn = (async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(init.body as string))
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }))
  }) as unknown as typeof fetch
  return { fetchFn, sent }
}

afterEach(() => {
  for (const t of [coachMessages, workoutSessions, trainingPrograms, userProfile]) db.delete(t).run()
})

async function openDay() {
  const bench = exId('Panca piana con bilanciere')
  const squat = exId('Squat con bilanciere')
  const prog = await json<{ id: number }>(
    req('POST', '/training/programs', {
      name: 'P',
      days: [
        {
          name: 'A',
          exercises: [
            { exerciseId: bench, sets: 3, repsMin: 8, repsMax: 10 },
            { exerciseId: squat, sets: 3, repsMin: 6, repsMax: 8 },
          ],
        },
      ],
    }),
  )
  const dayId = (await json<{ days: { id: number }[] }>(req('GET', `/training/programs/${prog.id}`))).days[0]!.id
  const session = await json<{ id: number }>(req('POST', '/training/sessions', { date: '2026-11-10', programDayId: dayId, place: 'palestra' }))
  return { bench, squat, sessionId: session.id }
}

describe('coach during a workout', () => {
  test('the CAMBI line comes off the reply', () => {
    expect(splitSwaps('Fai i piegamenti.\nCAMBI: [{"slot": 3, "to": 9}]')).toEqual({ text: 'Fai i piegamenti.', swaps: [{ slot: 3, to: 9 }] })
    expect(splitSwaps('Solo testo').swaps).toBeNull()
    expect(splitSwaps('Rotto\nCAMBI: [{"slot": "x"}]')).toEqual({ text: 'Rotto', swaps: null })
  })

  test("a run swapped for push-ups gets a strength target; numbers alone change today's target; a manual swap drops it", async () => {
    const run = exId('Corsa — fondo lento')
    const pushUps = exId('Piegamenti')
    const prog = await json<{ id: number }>(
      req('POST', '/training/programs', { name: 'P', days: [{ name: 'A', exercises: [{ exerciseId: run, durationMin: 30, cardioType: 'fondo lento' }] }] }),
    )
    const dayId = (await json<{ days: { id: number }[] }>(req('GET', `/training/programs/${prog.id}`))).days[0]!.id
    const { id: sessionId } = await json<{ id: number }>(req('POST', '/training/sessions', { date: '2026-11-10', programDayId: dayId, place: 'palestra' }))
    type Target = { sets: number | null; repsMin: number | null; repsMax: number | null; durationMin: number | null; cardioType: string | null }
    type View = { items: { exercise: { id: number }; target: Target }[] }
    type Card = { id: number; kind: string; content: string; data: { swaps: { to: number; shown?: Target }[] } }
    const card = async (reply: string) => {
      await sendSessionMessage(sessionId, 'x', { fetchFn: fakeModel(reply).fetchFn })
      return (await json<Card[]>(req('GET', `/coach/session/${sessionId}`))).at(-1)!
    }
    const target = async () => (await json<View>(req('GET', `/training/sessions/${sessionId}`))).items[0]!

    // No numbers from the model: a plain strength default instead of the run's 30 minutes.
    const swap = await card(`Fai i piegamenti.\nCAMBI: [{"slot": ${run}, "to": ${pushUps}}]`)
    expect(swap.kind).toBe('swaps')
    expect(swap.data.swaps[0]!.shown).toMatchObject({ sets: 3, repsMin: 8, repsMax: 12, durationMin: null })
    await req('POST', `/coach/session/${sessionId}/apply/${swap.id}`)
    expect((await target()).exercise.id).toBe(pushUps)
    expect((await target()).target).toMatchObject({ sets: 3, repsMin: 8, repsMax: 12, durationMin: null, cardioType: null })

    // "Make it 4 sets": same exercise, only the number changes, the rest stays.
    const more = await card(`Ok, 4 serie.\nCAMBI: [{"slot": ${run}, "sets": 4}]`)
    expect(more.content).toContain('Piegamenti: 4×8-12')
    await req('POST', `/coach/session/${sessionId}/apply/${more.id}`)
    expect((await target()).target).toMatchObject({ sets: 4, repsMin: 8, repsMax: 12 })
    // Nothing that changes: no card.
    expect((await card(`Già così.\nCAMBI: [{"slot": ${run}, "to": ${pushUps}}]`)).kind).toBe('text')

    // Back to the run by hand: the program's target again.
    await req('PUT', `/training/sessions/${sessionId}/swap`, { plannedExerciseId: run, exerciseId: null })
    expect((await target()).target).toMatchObject({ sets: null, durationMin: 30, cardioType: 'fondo lento' })
  })

  test('knows the session and the exercise on screen, offers swaps for today only, applied on tap', async () => {
    const { bench, squat, sessionId } = await openDay()
    const pushUps = exId('Piegamenti')
    const model = fakeModel(
      `Niente panca? Fai i piegamenti, stesso movimento.\nCAMBI: [{"slot": ${bench}, "to": ${pushUps}}, {"slot": 99999, "to": ${pushUps}}]`,
    )
    const answer = await sendSessionMessage(sessionId, 'La panca è occupata', { exerciseId: bench, fetchFn: model.fetchFn })
    expect(answer?.content).toBe('Niente panca? Fai i piegamenti, stesso movimento.')
    const prompt = model.sent[0]!.messages[0]!.content
    expect(prompt).toContain('CURRENT: "Panca piana con bilanciere"')
    expect(prompt).toContain(`"slot":${squat}`)

    // Its own thread: the main chat does not show it.
    const thread = await json<{ id: number; kind: string; data: { swaps: { slot: number; to: number }[]; applied: boolean } | null }[]>(
      req('GET', `/coach/session/${sessionId}`),
    )
    expect(thread.map((m) => m.kind)).toEqual(['text', 'text', 'swaps'])
    const card = thread[2]!
    // The slot that is not in the session is dropped.
    expect(card.data).toEqual({ swaps: [{ slot: bench, to: pushUps, from: 'Panca piana con bilanciere', toName: 'Piegamenti' }], applied: false })
    expect(await json<unknown[]>(req('GET', '/coach/chat'))).toEqual([])

    // Nothing changes until "Applica".
    type View = { items: { exercise: { id: number }; original: { id: number } | null }[] }
    expect((await json<View>(req('GET', `/training/sessions/${sessionId}`))).items[0]!.exercise.id).toBe(bench)
    const after = await json<{ kind: string; data: { applied: boolean } }[]>(req('POST', `/coach/session/${sessionId}/apply/${card.id}`))
    expect(after.at(-1)!.data.applied).toBe(true)
    const view = await json<View>(req('GET', `/training/sessions/${sessionId}`))
    expect(view.items[0]!.exercise.id).toBe(pushUps)
    expect(view.items[0]!.original?.id).toBe(bench)
    // The program is untouched.
    const prog = db.select().from(trainingPrograms).get()!
    type Full = { days: { exercises: { exerciseId: number }[] }[] }
    expect((await json<Full>(req('GET', `/training/programs/${prog.id}`))).days[0]!.exercises[0]!.exerciseId).toBe(bench)

    // The main chat's history never includes the session's thread.
    const main = fakeModel('Ciao')
    await sendMessage('ciao', { fetchFn: main.fetchFn })
    expect(main.sent[0]!.messages.map((m) => m.content)).not.toContain('La panca è occupata')
    // Deleting the session drops its thread.
    await req('DELETE', `/training/sessions/${sessionId}`)
    expect(
      db
        .select()
        .from(coachMessages)
        .all()
        .every((m) => m.sessionId === null),
    ).toBe(true)
  })

  test("another user's session behaves like a missing one", async () => {
    expect((await req('GET', '/coach/session/999999')).status).toBe(404)
    expect((await req('POST', '/coach/session/999999', { message: 'ciao' })).status).toBe(404)
    expect((await req('POST', '/coach/session/999999/apply/1')).status).toBe(404)
  })
})
