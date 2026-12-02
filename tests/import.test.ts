import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { and, eq } from 'drizzle-orm'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { aiCalls, aiProposals, coachMessages, exercises, trainingPrograms } from '@/server/db/schema'
import { generateImport, importMessages, prescription, type ImportDraft } from '@/server/coach/import'

process.env.REGOLO_API_KEY = 'test'

const req = (method: string, path: string, body?: unknown) =>
  app.request(`/api${path}`, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
const json = async <T>(r: Response | Promise<Response>) => (await (await r).json()) as T
const reply = (obj: unknown) => new Response(JSON.stringify({ choices: [{ message: { content: `\`\`\`json\n${JSON.stringify(obj)}\n\`\`\`` } }] }))
const exId = (name: string) => db.select().from(exercises).where(eq(exercises.name, name)).get()!.id

const TEXT = `SCHEDA A
Spinte manubri panca 30° 3x6-8 rec 90" (con set di avvicinamento)
French press manubri 3x12-10-8 rec 90"
Pullover manubrio 3x10 rec 60"
SCHEDA B
Pullover manubrio 3x12 rec 60"`

// What a good copy of TEXT looks like: one matched exercise, one pyramid, one new exercise used twice.
const copy = () => ({
  explanation: 'Ho trovato 2 giorni.',
  program: {
    name: 'Scheda del PT',
    goal: null,
    weeks: 8,
    notes: 'Riscaldamento: mobilità',
    days: [
      {
        name: 'A',
        weekday: null,
        exercises: [
          {
            source: 'Spinte manubri panca 30° 3x6-8',
            exerciseId: exId('Panca inclinata con manubri'),
            sets: 3,
            repsMin: 6,
            repsMax: 8,
            restSec: 90,
            notes: null,
            warmupSets: 2,
            // Paired with the French press that follows.
            supersetWithNext: true,
            doubt: null,
          },
          {
            source: 'French press manubri 3x12-10-8',
            exerciseId: exId('French press'),
            sets: 3,
            repsMin: 8,
            repsMax: 12,
            restSec: 90,
            notes: '12-10-8',
            scheme: '12-10-8',
            doubt: null,
          },
          {
            source: 'Pullover manubrio 3x10',
            exerciseId: null,
            newExercise: {
              name: 'Pullover con manubrio',
              kind: 'pesi',
              pattern: 'tirata_verticale',
              muscles: ['dorso', 'petto'],
              equipment: ['manubri', 'panca'],
            },
            sets: 3,
            repsMin: 10,
            repsMax: 10,
            restSec: 60,
          },
        ],
      },
      {
        name: 'B',
        weekday: null,
        exercises: [
          {
            source: 'Pullover manubrio 3x12',
            exerciseId: null,
            newExercise: { name: 'pullover con manubrio', kind: 'pesi', muscles: ['dorso'] },
            sets: 3,
            repsMin: 12,
            repsMax: 12,
            restSec: 60,
          },
        ],
      },
    ],
  },
})

afterEach(() => {
  for (const t of [coachMessages, aiProposals, trainingPrograms, aiCalls]) db.delete(t).run()
  db.delete(exercises).where(eq(exercises.name, 'Pullover con manubrio')).run()
})

// The background generation is done when the proposal leaves "in_corso".
async function settled(id: number) {
  for (let i = 0; i < 50; i++) {
    const p = db.select().from(aiProposals).where(eq(aiProposals.id, id)).get()!
    if (p.status !== 'in_corso') return p
    await Bun.sleep(10)
  }
  throw new Error('still running')
}

describe('importing the trainer’s program', () => {
  test('the prompt carries the PDF text, the catalog and the person’s note', () => {
    const [system, user] = importMessages(TEXT, 'Mi alleno lunedì e giovedì')
    expect(system!.content).toContain('TRANSCRIBE')
    expect(user!.content).toContain('French press manubri 3x12-10-8')
    expect(user!.content).toContain('"Mi alleno lunedì e giovedì"')
    expect(user!.content).toContain('Panca inclinata con manubri')
  })

  test('a copy: catalog matches, one new exercise for both days, every row in every version', async () => {
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => reply(copy()))
    const r = await generateImport(importMessages(TEXT, null))
    fetchSpy.mockRestore()
    expect(r.attempts).toBe(1)
    expect(r.draft.newExercises).toHaveLength(1)
    const [a, b] = r.draft.days
    expect(a!.exercises.map((e) => e.exerciseId)).toEqual([exId('Panca inclinata con manubri'), exId('French press'), -1])
    expect(b!.exercises[0]!.exerciseId).toBe(-1)
    expect(a!.exercises.every((e) => e.minLevel === 1 && e.maxLevel === 3)).toBe(true)
    expect(a!.exercises[0]).toMatchObject({ warmupSets: 2 })
    expect(a!.exercises[1]).toMatchObject({ sets: 3, repsMin: 8, repsMax: 12, repsBySet: [12, 10, 8], notes: null })
  })

  // The tester's program (2026-12-01): what the model got wrong there, put right by the catalog's other names.
  test('the code puts right a match the line names more fully, and a "new" exercise the catalog has', async () => {
    const row = (source: string, pick: string | null, extra: Record<string, unknown> = {}) => ({
      source,
      exerciseId: pick ? exId(pick) : null,
      sets: 3,
      repsMin: 10,
      repsMax: 10,
      restSec: 60,
      ...extra,
    })
    const out = {
      explanation: 'Ok.',
      program: {
        name: 'PT',
        days: [
          {
            name: 'A',
            exercises: [
              row("croci p.piana man. 3 12 60''", 'Croci ai cavi', { doubt: 'Ho abbinato a Croci ai cavi per analogia.' }),
              row("spinte ai cavi 4 12-10-8-8 90''", 'Croci ai cavi'),
              row("curl concentrato man. 3 12-10-8 60''", 'Curl con manubri', { doubt: 'Piramide.' }),
              row("squat mtp 3 12-10-8 90''", 'Squat con bilanciere'),
              row("lat pull down singolo 4 10/10 60''", 'Lat machine', { perSide: true }),
              row("affondi bulgari 3 8/8 90''", 'Affondi con manubri', { repsMin: 8, repsMax: 8, perSide: true }),
              row("affondi indietro 4 12 60''", 'Affondi', { repsMin: 12, repsMax: 12, perSide: true }),
              // A circuit on one line: the model's pick is named there, the other exercise is not a refinement of it.
              row('circuito 3 giri: burpees 10, mountain climber 30"', 'Burpees'),
              // Right already: kept.
              row("alzate laterali p.45° 4 10/10 60''", 'Alzate laterali'),
              row('Glute bridge 4x15', null, { newExercise: { name: 'Glute bridge', kind: 'corpo_libero', muscles: ['glutei'] } }),
              row('croci panca 30° man.', null, {
                newExercise: { name: 'Croci alla panca inclinata 30° con manubri', kind: 'pesi', muscles: ['petto'], aliases: ['croci p.30° man.'] },
              }),
              row('pullover manubrio 3x10', null, {
                newExercise: { name: 'Pullover a 45° con manubrio', kind: 'pesi', muscles: ['dorso'], aliases: ['pullover man.'] },
              }),
            ],
          },
        ],
      },
    }
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => reply(out))
    const r = await generateImport(importMessages('x', null))
    fetchSpy.mockRestore()
    const rows = r.draft.days[0]!.exercises
    const name = (id: number) =>
      id < 0 ? r.draft.newExercises.find((n) => n.id === id)!.name : db.select().from(exercises).where(eq(exercises.id, id)).get()!.name
    expect(rows.map((e) => name(e.exerciseId))).toEqual([
      'Croci con manubri',
      'Spinte ai cavi',
      'Curl concentrato',
      'Squat al multipower',
      'Lat machine a un braccio',
      'Squat bulgaro',
      'Affondi indietro',
      'Burpees',
      'Alzate laterali',
      'Ponte glutei',
      'Croci su panca inclinata con manubri',
      'Pullover con manubrio',
    ])
    // The doubt about the wrong pick goes, any other stays.
    expect(rows.map((e) => e.doubt).slice(0, 3)).toEqual([null, null, 'Piramide.'])
    // Reps per side: a one-arm exercise counts one arm (said in the notes), a sided one both sides.
    expect(rows[4]).toMatchObject({ repsMin: 10, repsMax: 10, notes: 'per lato' })
    expect(rows[5]).toMatchObject({ repsMin: 16, repsMax: 16 })
    // "Per side" from the model on a line that says nothing of sides: the line decides, no doubling.
    expect(rows[6]).toMatchObject({ repsMin: 12, repsMax: 12 })
    // The truly new one keeps the trainer's name for next time, and no angle in its own.
    expect(r.draft.newExercises).toEqual([expect.objectContaining({ name: 'Pullover con manubrio', aliases: ['pullover man.'] })])
  })

  test('the prompt lists the other names and the trainer shorthand', () => {
    const [system, user] = importMessages(TEXT, null)
    expect(system!.content).toContain('"mtp" multipower')
    expect(user!.content).toContain('"aka":["lat pulldown"')
  })

  test('the app derives pyramids, per-side reps and held seconds itself', () => {
    // The scheme becomes one target per set (and the range); the notes keep only the trainer's words.
    expect(prescription({ repsMin: 6, repsMax: 6, notes: '8-6-6-4 · ultima al limite' }, { scheme: '8-6-6-4' })).toEqual({
      repsMin: 4,
      repsMax: 8,
      repsBySet: [8, 6, 6, 4],
      notes: 'ultima al limite',
    })
    expect(prescription({ notes: '12-10-8' }, { scheme: '12-10-8' }).notes).toBeNull()
    // Four sets written with three numbers: the last one again.
    expect(prescription({}, { scheme: '12-10-8', sets: 4 }).repsBySet).toEqual([12, 10, 8, 8])
    // A pyramid per side on a sided exercise: each set counts both sides.
    expect(prescription({}, { scheme: '10-8', perSide: true, sided: true }).repsBySet).toEqual([20, 16])
    // "10/10": doubled only where the app counts both sides; elsewhere one side's reps, said in the notes.
    expect(prescription({ repsMin: 10, repsMax: 10 }, { perSide: true, sided: true })).toMatchObject({ repsMin: 20, repsMax: 20 })
    expect(prescription({ repsMin: 10, repsMax: 10 }, { perSide: true })).toEqual({ repsMin: 10, repsMax: 10, repsBySet: null, notes: 'per lato' })
    // A held position left without seconds: the hold from the line, not the rest after it.
    expect(prescription({}, { timed: true, source: 'Plank 3x40" rec 30"' })).toMatchObject({ repsMin: 40, repsMax: 40 })
    expect(prescription({ repsMin: 60, repsMax: 60 }, { timed: true, source: 'Plank 3x40"' })).toMatchObject({ repsMin: 60 })
    expect(prescription({}, { timed: false, source: 'Squat 3x10 rec 90"' })).toMatchObject({ repsMin: null })
  })

  test('an unknown id goes back to the model to fix', async () => {
    const bad = copy()
    bad.program.days[0]!.exercises[0]!.exerciseId = 999999
    let calls = 0
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => reply(calls++ === 0 ? bad : copy()))
    const r = await generateImport(importMessages(TEXT, null))
    const retry = JSON.parse((fetchSpy.mock.calls[1]![1] as RequestInit).body as string) as { messages: { content: string }[] }
    fetchSpy.mockRestore()
    expect(r.attempts).toBe(2)
    expect(retry.messages.at(-1)!.content).toContain('999999')
  })

  test('from the text to the active program, with a correction in between', async () => {
    expect((await req('POST', '/coach/import', { text: 'troppo corto' })).status).toBe(400)

    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => reply(copy()))
    const started = await req('POST', '/coach/import', { text: TEXT, note: 'Lunedì e giovedì' })
    expect(started.status).toBe(202)
    const first = await settled(((await started.json()) as { id: number }).id)
    expect(first).toMatchObject({ status: 'bozza', origin: 'importazione', kind: 'scheda' })
    // In the chat like any other draft: what was asked, then the card that follows the draft.
    const chat = () => db.select().from(coachMessages).where(eq(coachMessages.userId, 1)).all()
    expect(chat().map((m) => [m.role, m.kind, m.proposalId])).toEqual([
      ['user', 'action', null],
      ['assistant', 'proposal', first.id],
    ])
    expect(chat()[0]!.content).toBe('Importa la scheda del PT: Lunedì e giovedì')

    // "No, it's not right": a new draft from the same conversation plus the correction.
    const fixed = copy()
    fixed.program.days[0]!.weekday = 1
    fetchSpy.mockImplementation(async () => reply(fixed))
    const corrected = await json<{ id: number }>(req('POST', `/coach/proposals/${first.id}/correct`, { message: 'Il giorno A è il lunedì' }))
    const second = await settled(corrected.id)
    const lastCall = JSON.parse((fetchSpy.mock.calls.at(-1)![1] as RequestInit).body as string) as { messages: { role: string; content: string }[] }
    fetchSpy.mockRestore()
    expect(lastCall.messages.at(-1)!.content).toContain('Il giorno A è il lunedì')
    expect(lastCall.messages.some((m) => m.content.includes('French press manubri 3x12-10-8'))).toBe(true)
    expect(db.select().from(aiProposals).where(eq(aiProposals.id, first.id)).get()!.status).toBe('scartata')
    expect((second.draft as ImportDraft).days[0]!.weekday).toBe(1)
    // The correction is a new turn of the chat, with a card for the new draft.
    expect(
      chat()
        .slice(2)
        .map((m) => [m.role, m.kind, m.proposalId, m.role === 'user' ? m.content : null]),
    ).toEqual([
      ['user', 'action', null, 'Correggi la scheda: Il giorno A è il lunedì'],
      ['assistant', 'proposal', second.id, null],
    ])

    // "Yes, create it": the new exercise joins the catalog once, the program is active and marked as the trainer's.
    const approved = await json<{ appliedId: number }>(req('POST', `/coach/proposals/${second.id}/approve`))
    const program = db.select().from(trainingPrograms).where(eq(trainingPrograms.id, approved.appliedId)).get()!
    expect(program).toMatchObject({ name: 'Scheda del PT', source: 'pt', isActive: true, notes: 'Riscaldamento: mobilità' })
    const made = db
      .select()
      .from(exercises)
      .where(and(eq(exercises.userId, 1), eq(exercises.name, 'Pullover con manubrio')))
      .all()
    expect(made).toHaveLength(1)
    expect(made[0]).toMatchObject({ kind: 'pesi', muscles: ['dorso', 'petto'], equipment: ['manubri', 'panca'] })
    type Program = {
      days: {
        name: string
        weekday: number | null
        exercises: {
          exerciseId: number
          notes: string | null
          sets: number | null
          repsBySet: number[] | null
          warmupSets: number | null
          supersetWithNext: boolean
        }[]
      }[]
    }
    const saved = await json<Program>(req('GET', `/training/programs/${approved.appliedId}`))
    expect(saved.days.map((d) => [d.name, d.weekday])).toEqual([
      ['A', 1],
      ['B', null],
    ])
    expect(saved.days[1]!.exercises[0]!.exerciseId).toBe(made[0]!.id)
    // The pyramid and the ramp-up sets reach the program.
    expect(saved.days[0]!.exercises.slice(0, 2)).toMatchObject([
      { warmupSets: 2, repsBySet: null },
      { sets: 3, repsBySet: [12, 10, 8] },
    ])
    // The superset too.
    expect(saved.days[0]!.exercises.map((e) => e.supersetWithNext)).toEqual([true, false, false])
  })

  test('photos are read into text by the coach, at most four, counted as a short call', async () => {
    const photo = 'data:image/jpeg;base64,/9j/AAAA'
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ choices: [{ message: { content: TEXT } }] })))
    const r = await req('POST', '/coach/import/read', { images: [photo, photo] })
    const sent = JSON.parse((fetchSpy.mock.calls[0]![1] as RequestInit).body as string) as { messages: { content: unknown }[] }
    fetchSpy.mockRestore()
    expect(r.status).toBe(200)
    expect(((await r.json()) as { text: string }).text).toBe(TEXT)
    // Both images reach the model, after the request.
    expect(sent.messages[1]!.content).toEqual([
      { type: 'text', text: 'Write out this training program.' },
      { type: 'image_url', image_url: { url: photo } },
      { type: 'image_url', image_url: { url: photo } },
    ])
    expect(db.select().from(aiCalls).where(eq(aiCalls.kind, 'lettura_scheda')).all()).toHaveLength(1)

    expect((await req('POST', '/coach/import/read', { images: Array(5).fill(photo) })).status).toBe(400)
    expect((await req('POST', '/coach/import/read', { images: ['data:text/html;base64,AAAA'] })).status).toBe(400)
  })

  test('photos with no program in them: the page is told so', async () => {
    const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'NONE' } }] })))
    const r = await req('POST', '/coach/import/read', { images: ['data:image/png;base64,AAAA'] })
    fetchSpy.mockRestore()
    expect(r.status).toBe(502)
    expect(((await r.json()) as { error: string }).error).toContain('scheda di allenamento leggibile')
  })

  test('only imported drafts can be corrected', async () => {
    const p = db.insert(aiProposals).values({ userId: 1, kind: 'scheda', origin: 'generazione', status: 'bozza', model: 'm' }).returning().get()
    expect((await req('POST', `/coach/proposals/${p.id}/correct`, { message: 'x' })).status).toBe(404)
  })
})
