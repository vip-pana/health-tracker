import { afterEach, describe, expect, test } from 'bun:test'
import { eq } from 'drizzle-orm'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { exercises, trainingPrograms, workoutSessions } from '@/server/db/schema'
import { routinesFor, type Routines } from '@/shared/routines'

const req = (method: string, path: string, body?: unknown) =>
  app.request(`/api${path}`, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
const json = async <T>(r: Response | Promise<Response>) => (await (await r).json()) as T
const ex = (name: string) => db.select().from(exercises).where(eq(exercises.name, name)).get()!

afterEach(() => {
  for (const t of [workoutSessions, trainingPrograms]) db.delete(t).run()
})

describe('warm-up and cool-down', () => {
  test('follow the movements of the day, in order, with a ramp-up tip for the first lift', () => {
    const r = routinesFor([ex('Squat con bilanciere'), ex('Panca piana con bilanciere'), ex('Plank')], 2)!
    const warm = r.warmup.drills.map((d) => d.id)
    expect(warm[0]).toBe('marcia')
    expect(warm.indexOf('squat-lenti')).toBeLessThan(warm.indexOf('circonduzioni'))
    expect(warm).toContain('cat-cow')
    expect(r.warmup.tip).toEqual({ code: 'ramp', exercise: 'Squat con bilanciere' })
    const cool = r.cooldown.drills.map((d) => d.id)
    expect(cool).toEqual(expect.arrayContaining(['quadricipiti', 'pettorali', 'cobra']))
    // Same drill never twice; lengths in a sensible range.
    expect(new Set(warm).size).toBe(warm.length)
    expect(r.warmup.sec).toBeGreaterThanOrEqual(180)
    expect(r.warmup.sec).toBeLessThanOrEqual(480)
    expect(r.cooldown.sec).toBeLessThanOrEqual(480)
  })

  test('longer versions get more, a running day gets running drills, nothing for an empty day', () => {
    const day = [ex('Squat con bilanciere'), ex('Stacco rumeno con manubri'), ex('Panca piana con bilanciere'), ex('Rematore con bilanciere')]
    expect(routinesFor(day, 1)!.warmup.drills.length).toBeLessThan(routinesFor(day, 3)!.warmup.drills.length)
    expect(routinesFor(day, 1)!.cooldown.sec).toBeLessThan(routinesFor(day, 3)!.cooldown.sec)
    const run = routinesFor([ex('Corsa — fondo lento')], 2)!
    expect(run.warmup.drills.map((d) => d.id)).toEqual(['camminata', 'skip', 'calciata', 'slanci-gamba'])
    expect(run.cooldown.drills.map((d) => d.id)).toContain('polpacci')
    expect(routinesFor([], 2)).toBeNull()
  })

  test('a program session carries them and remembers when they are done', async () => {
    const squat = ex('Squat con bilanciere').id
    const prog = await json<{ id: number }>(
      req('POST', '/training/programs', { name: 'P', days: [{ name: 'Gambe', exercises: [{ exerciseId: squat, sets: 3 }] }] }),
    )
    const dayId = (await json<{ days: { id: number }[] }>(req('GET', `/training/programs/${prog.id}`))).days[0]!.id
    const s = await json<{ id: number }>(req('POST', '/training/sessions', { date: '2026-11-03', programDayId: dayId }))
    type View = { routines: Routines | null; session: { warmupDone: boolean; cooldownDone: boolean } }
    const v = await json<View>(req('GET', `/training/sessions/${s.id}`))
    expect(v.routines!.warmup.drills.map((d) => d.id)).toContain('squat-lenti')
    expect(v.session).toMatchObject({ warmupDone: false, cooldownDone: false })
    expect((await req('PUT', `/training/sessions/${s.id}/routine`, { part: 'warmup', done: true })).status).toBe(200)
    expect((await json<View>(req('GET', `/training/sessions/${s.id}`))).session).toMatchObject({ warmupDone: true, cooldownDone: false })
    expect((await req('PUT', `/training/sessions/999999/routine`, { part: 'cooldown', done: true })).status).toBe(404)

    // "Salta esercizio" and back ("Fallo ora"): the slot is kept once, then dropped.
    type Skip = { session: { skipped: number[] } }
    expect((await req('PUT', `/training/sessions/${s.id}/skip`, { plannedExerciseId: squat, skipped: true })).status).toBe(200)
    await req('PUT', `/training/sessions/${s.id}/skip`, { plannedExerciseId: squat, skipped: true })
    expect((await json<Skip>(req('GET', `/training/sessions/${s.id}`))).session.skipped).toEqual([squat])
    await req('PUT', `/training/sessions/${s.id}/skip`, { plannedExerciseId: squat, skipped: false })
    expect((await json<Skip>(req('GET', `/training/sessions/${s.id}`))).session.skipped).toEqual([])
    expect((await req('PUT', `/training/sessions/999999/skip`, { plannedExerciseId: squat, skipped: true })).status).toBe(404)

    // A logged activity has none.
    const walk = await json<{ id: number }>(req('POST', '/training/sessions/log', { date: '2026-11-02', activity: 'camminata', durationMin: 60 }))
    expect((await json<View>(req('GET', `/training/sessions/${walk.id}`))).routines).toBeNull()
  })
})
