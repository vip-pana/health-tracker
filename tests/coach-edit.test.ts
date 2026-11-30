import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { eq } from 'drizzle-orm'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { aiCalls, aiProposals, bodyWeights, coachMessages, exercises, programDays, trainingPrograms, userProfile } from '@/server/db/schema'
import { seedExercises } from '@/server/exercise-seed'

process.env.REGOLO_API_KEY = 'test'

const llm = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }))
const exerciseId = (name: string) => db.select().from(exercises).where(eq(exercises.name, name)).get()!.id
const post = (path: string, body: unknown) =>
  app.request(`/api${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

async function poll(id: number) {
  let p = { status: 'in_corso' } as { status: string; targetId?: number | null; sent?: unknown }
  for (let i = 0; i < 100 && p.status === 'in_corso'; i++) {
    await Bun.sleep(10)
    p = (await (await app.request(`/api/coach/proposals/${id}`)).json()) as typeof p
  }
  return p
}

beforeEach(() => {
  seedExercises(1)
  db.insert(userProfile)
    .values({
      birthDate: '1990-01-01',
      sex: 'm',
      heightCm: 180,
      activityLevel: 'moderato',
      goal: 'mantenere',
      trainingDaysPerWeek: 3,
      sessionMinutes: 45,
      trainingPlaces: ['casa'],
      equipmentByPlace: { casa: ['manubri'] },
    })
    .run()
  db.insert(bodyWeights).values({ date: '2026-10-30', weightKg: 80 }).run()
})

afterEach(() => {
  for (const t of [coachMessages, aiProposals, aiCalls, trainingPrograms, userProfile, bodyWeights]) db.delete(t).run()
})

describe('coach edits a program from its "Chiedi al coach"', () => {
  test('the change is offered for that program, and approving it updates the program in place', async () => {
    const goblet = exerciseId('Goblet squat')
    const push = exerciseId('Piegamenti')
    const row = exerciseId('Rematore con manubrio')
    const raises = exerciseId('Alzate laterali')
    const rows = (...ids: number[]) => ids.map((id) => ({ exerciseId: id, sets: 3, repsMin: 8, repsMax: 12, restSec: 90 }))
    const created = (await (
      await post('/training/programs', {
        name: 'Casa 3 giorni',
        goal: 'forza',
        days: [
          { name: 'A — Gambe e spinta', weekday: 1, exercises: rows(goblet, push) },
          { name: 'B — Tirata', weekday: 3, exercises: rows(row) },
        ],
      })
    ).json()) as { id: number }
    const daysBefore = db.select().from(programDays).where(eq(programDays.programId, created.id)).all()

    // The coach's draft: the same program with the push-ups swapped for lateral raises.
    const edited = {
      explanation: 'Ho tolto i piegamenti per la spalla.',
      program: {
        name: 'Casa 3 giorni',
        goal: 'forza',
        days: [
          { name: 'A — Gambe e spinta', weekday: 1, exercises: rows(goblet, raises) },
          { name: 'B — Tirata', weekday: 3, exercises: rows(row) },
        ],
      },
    }
    let calls = 0
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () =>
      ++calls === 1 ? llm('Togliamo i piegamenti.\nAZIONE: {"kind":"scheda","request":"togliere i piegamenti"}') : llm(JSON.stringify(edited)),
    )

    await (await post('/coach/chat', { message: 'mi fa male la spalla nei piegamenti', programId: created.id })).text()
    // The program, whole, went to the coach with the message.
    expect(JSON.stringify(fetchSpy.mock.calls[0]![1]?.body)).toContain('EDITING')
    expect(JSON.stringify(fetchSpy.mock.calls[0]![1]?.body)).toContain('RECENT_SESSIONS')
    const suggestion = db
      .select()
      .from(coachMessages)
      .all()
      .find((m) => m.kind === 'suggestion')!
    expect(suggestion.data).toEqual({ kind: 'scheda', request: 'togliere i piegamenti', programId: created.id })

    expect((await post(`/coach/chat/${suggestion.id}/accept`, {})).status).toBe(202)
    const proposal = db.select().from(aiProposals).get()!
    expect(proposal.targetId).toBe(created.id)
    const p = await poll(proposal.id)
    fetchSpy.mockRestore()
    expect(p.status).toBe('bozza')
    expect(JSON.stringify(p.sent)).toContain('Change ONLY what the person asks')
    // What the coach needs to place a day: the sessions of the last weeks, day by day.
    expect(JSON.stringify(p.sent)).toContain('RECENT_SESSIONS')

    const approved = (await (await post(`/coach/proposals/${proposal.id}/approve`, {})).json()) as { appliedId: number }
    // The same program, changed: no copy, and its days keep their ids (and so their past sessions).
    expect(approved.appliedId).toBe(created.id)
    expect(db.select().from(trainingPrograms).all()).toHaveLength(1)
    const daysAfter = db.select().from(programDays).where(eq(programDays.programId, created.id)).all()
    expect(daysAfter.map((d) => d.id).sort()).toEqual(daysBefore.map((d) => d.id).sort())
    const full = (await (await app.request(`/api/training/programs/${created.id}`)).json()) as {
      program: { isActive: boolean }
      days: { name: string; exercises: { exerciseId: number }[] }[]
    }
    expect(full.program.isActive).toBe(true)
    expect(full.days[0]!.exercises.map((e) => e.exerciseId)).toEqual([goblet, raises])
  })

  test('a program that is not there (or not yours): an ordinary suggestion, for a new program', async () => {
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => llm('Ok.\nAZIONE: {"kind":"scheda","request":"più corsa"}'))
    await (await post('/coach/chat', { message: 'più corsa', programId: 987654 })).text()
    fetchSpy.mockRestore()
    const suggestion = db
      .select()
      .from(coachMessages)
      .all()
      .find((m) => m.kind === 'suggestion')!
    expect(suggestion.data).toEqual({ kind: 'scheda', request: 'più corsa' })
  })
})
