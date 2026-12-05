import { afterEach, describe, expect, test } from 'bun:test'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { bodyWeights, diaryDays, exercises, plans, trainingPrograms, userProfile, workoutSessions } from '@/server/db/schema'
import { profileSnapshot, serverToday } from '@/server/profile'
import { seedExercises } from '@/server/exercise-seed'
import {
  estimateMinutes,
  fatigueAlert,
  oneRepMax,
  pace,
  progression,
  repsForSet,
  sessionKcal,
  setReps,
  supersetGroups,
  supersetStep,
  warmupLadder,
} from '@/shared/training'
import { eq } from 'drizzle-orm'

const req = (method: string, path: string, body?: unknown) =>
  app.request(`/api${path}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
const json = async <T>(r: Response | Promise<Response>) => (await (await r).json()) as T

const exId = (name: string) => db.select().from(exercises).where(eq(exercises.name, name)).get()!.id

afterEach(() => {
  for (const t of [workoutSessions, trainingPrograms, diaryDays, bodyWeights, plans, userProfile]) db.delete(t).run()
})

describe('training rules', () => {
  const t = { sets: 3, repsMin: 6, repsMax: 10, targetLoadKg: null }
  test('double progression', () => {
    const all10 = [1, 2, 3].map(() => ({ reps: 10, loadKg: 60 }))
    expect(progression('pesi', false, t, all10)).toMatchObject({ loadKg: 62.5, reps: 6 })
    // Compound: +5% rounded to 2.5 kg, at least 2.5.
    expect(
      progression(
        'pesi',
        true,
        t,
        all10.map((s) => ({ ...s, loadKg: 100 })),
      ),
    ).toMatchObject({ loadKg: 105 })
    expect(
      progression('pesi', true, t, [
        { reps: 10, loadKg: 60 },
        { reps: 9, loadKg: 60 },
        { reps: 8, loadKg: 60 },
      ]),
    ).toMatchObject({
      loadKg: 60,
      reps: 10,
    })
    expect(
      progression(
        'corpo_libero',
        true,
        t,
        all10.map((s) => ({ ...s, loadKg: null })),
      ),
    ).toMatchObject({ loadKg: null, reps: 10, note: { code: 'bw_harder' } })
    expect(progression('pesi', false, t, []).loadKg).toBeNull()
  })

  test('weights: the note says the floor and the next load; no kg logged asks for them', () => {
    const t = { sets: 3, repsMin: 8, repsMax: 12, targetLoadKg: null }
    const short = [12, 11, 10].map((reps) => ({ reps, loadKg: 20 }))
    expect(progression('pesi', false, t, short)).toMatchObject({ loadKg: 20, reps: 12, note: { code: 'load_same', load: 20, next: 22.5 } })
    const all12 = [1, 2, 3].map(() => ({ reps: 12, loadKg: 20 }))
    expect(progression('pesi', false, t, all12)).toMatchObject({ loadKg: 22.5, note: { code: 'load_up', load: 22.5, step: 2.5 } })
    const noKg = [1, 2, 3].map(() => ({ reps: 12, loadKg: null }))
    expect(progression('pesi', false, t, noKg)).toMatchObject({ loadKg: null, reps: 12, note: { code: 'no_load' } })
  })

  test('last session effort tunes the step', () => {
    const all10 = [1, 2, 3].map(() => ({ reps: 10, loadKg: 60 }))
    // At the limit: same load, consolidate.
    expect(progression('pesi', false, t, all10, false, 9)).toMatchObject({ loadKg: 60, reps: 10 })
    // Easy: double step.
    expect(progression('pesi', false, t, all10, false, 4)).toMatchObject({ loadKg: 65 })
    expect(progression('pesi', false, t, all10, false, 7)).toMatchObject({ loadKg: 62.5 })
    const bw = all10.map((s) => ({ ...s, loadKg: null }))
    expect(progression('corpo_libero', false, t, bw, false, 10).reps).toBe(10)
    // Bodyweight never goes above the plan's range: at the top, a harder variant.
    expect(progression('corpo_libero', false, t, bw, false, 5)).toMatchObject({ reps: 10, note: { code: 'bw_harder', easy: true } })
    expect(progression('corpo_libero', false, t, bw, false, 7)).toMatchObject({ reps: 10, note: { code: 'bw_harder', easy: false } })
    expect(progression('corpo_libero', false, t, [{ reps: 16, loadKg: null }, ...bw.slice(1)], false, 7).reps).toBe(10)
    const hold = { sets: 3, repsMin: 30, repsMax: 45, targetLoadKg: null }
    const held = [1, 2, 3].map(() => ({ reps: 45, loadKg: null }))
    expect(progression('corpo_libero', false, hold, held, true, 9).reps).toBe(45)
    expect(progression('corpo_libero', false, hold, held, true, 3).reps).toBe(55)
  })

  test('fatigue alert and effort-scaled kcal', () => {
    expect(fatigueAlert([9, 10, 5])).toEqual({ rpes: [9, 10] })
    expect(fatigueAlert([8, 8, 9])).toEqual({ rpes: [8, 8, 9] })
    expect(fatigueAlert([9, 7, 9])).toBeNull()
    expect(fatigueAlert([9])).toBeNull()
    expect(fatigueAlert([])).toBeNull()
    const base = sessionKcal('pesi', 60, 80)
    expect(sessionKcal('pesi', 60, 80, null, 5)).toBe(base)
    expect(sessionKcal('pesi', 60, 80, null, 9)).toBeGreaterThan(base)
    expect(sessionKcal('pesi', 60, 80, null, 2)).toBeLessThan(base)
    // A run's speed already says how hard it was.
    expect(sessionKcal('cardio', 50, 80, 10, 9)).toBe(sessionKcal('cardio', 50, 80, 10))
  })

  test('held positions progress in seconds', () => {
    const hold = { sets: 3, repsMin: 30, repsMax: 45, targetLoadKg: null }
    expect(progression('corpo_libero', false, hold, [], true)).toMatchObject({ reps: 45, loadKg: null })
    expect(progression('corpo_libero', false, { ...hold, repsMin: null, repsMax: null }, [], true).reps).toBe(30)
    const all45 = [1, 2, 3].map(() => ({ reps: 45, loadKg: null }))
    expect(progression('corpo_libero', false, hold, all45, true)).toMatchObject({ reps: 50 })
    expect(
      progression(
        'corpo_libero',
        false,
        hold,
        [
          { reps: 45, loadKg: null },
          { reps: 30, loadKg: null },
        ],
        true,
      ).reps,
    ).toBe(45)
  })

  test('estimates', () => {
    expect(oneRepMax(100, 5)).toBe(116.7)
    expect(pace(10, 55)).toBe('5:30/km')
    expect(sessionKcal('pesi', 60, 80)).toBe(320)
    // 10 km/h → MET 16 clamped to 14.
    expect(sessionKcal('cardio', 60, 80, 10)).toBe(1040)
  })
})

describe('training API', () => {
  test('sessions start only from a program day; an activity done without one is logged, priced by its MET', async () => {
    db.insert(bodyWeights).values({ date: '2026-10-20', weightKg: 80 }).run()
    expect((await req('POST', '/training/sessions', { date: '2026-10-27', programDayId: null, activity: 'corsa' })).status).toBe(400)
    expect((await req('POST', '/training/sessions', { date: '2026-10-27' })).status).toBe(400)
    expect((await req('POST', '/training/sessions', { date: '2026-10-27', programDayId: 999999 })).status).toBe(404)

    // A walk with no km: its cardio set with the time only, priced by the activity's MET: 60′ at 4.3 → 3.3 net × 80 kg × 1 h.
    type Session = { id: number; label: string; activity: string | null; kcalEst: number | null }
    const walk = await json<Session>(req('POST', '/training/sessions/log', { date: '2026-10-28', activity: 'camminata', durationMin: 60 }))
    expect(walk).toMatchObject({ label: 'Camminata', activity: 'camminata', kcalEst: 264 })
    type View = { items: { exercise: { name: string }; sets: { durationMin: number; distanceKm: number | null }[] }[] }
    const items = (await json<View>(req('GET', `/training/sessions/${walk.id}`))).items
    expect(items.map((i) => i.exercise.name)).toEqual(['Camminata veloce'])
    expect(items[0]!.sets).toMatchObject([{ durationMin: 60, distanceKm: null }])
    // Activities removed from the app are refused.
    expect((await req('POST', '/training/sessions/log', { date: '2026-10-28', activity: 'padel', durationMin: 60 })).status).toBe(400)
    // Sent twice with the same clientId (a coach card tapped again after a lost answer): one session.
    const run = { date: '2026-10-28', activity: 'corsa', durationMin: 30, clientId: 'coach-card-7' }
    const first = await json<Session>(req('POST', '/training/sessions/log', run))
    expect((await json<Session>(req('POST', '/training/sessions/log', run))).id).toBe(first.id)
  })

  test('log an activity done outside the app: a finished session with its cardio set, on a past day', async () => {
    db.insert(bodyWeights).values({ date: '2026-10-20', weightKg: 80 }).run()
    type Session = { id: number; label: string; finishedAt: string | null; durationMin: number; kcalEst: number | null; date: string }
    type View = { items: { exercise: { name: string }; sets: { durationMin: number; distanceKm: number; avgHr: number }[] }[] }

    const run = await json<Session>(
      req('POST', '/training/sessions/log', { date: '2026-10-25', activity: 'corsa', durationMin: 60, distanceKm: 10, avgHr: 150, notes: 'Lungo' }),
    )
    expect(run).toMatchObject({ label: 'Corsa', date: '2026-10-25', durationMin: 60 })
    expect(run.finishedAt).not.toBeNull()
    // Speed-based MET, as for a run logged in the app: 10 km/h → 14 net 13 × 80 kg.
    expect(run.kcalEst).toBe(1040)
    const view = await json<View>(req('GET', `/training/sessions/${run.id}`))
    expect(view.items.map((i) => i.exercise.name)).toEqual(['Corsa — fondo lento'])
    expect(view.items[0]!.sets).toMatchObject([{ durationMin: 60, distanceKm: 10, avgHr: 150 }])
    expect(db.select().from(diaryDays).where(eq(diaryDays.date, '2026-10-25')).get()?.dayType).toBe('allenamento')

    // A ride with no km, priced by the activity's MET (60′ at 7.5 → 6.5 net × 80 kg).
    const ride = await json<Session>(req('POST', '/training/sessions/log', { date: '2026-10-26', activity: 'bici', durationMin: 60 }))
    expect(ride.kcalEst).toBe(520)

    // The week strip sees the finished sessions of the same Monday–Sunday week only.
    type Week = { week: { id: number; date: string; setCount: number }[] }
    expect((await json<Week>(req('GET', '/training/today/2026-10-28'))).week).toEqual([
      expect.objectContaining({ id: ride.id, date: '2026-10-26', setCount: 0 }),
    ])
    expect((await json<Week>(req('GET', '/training/today/2026-10-25'))).week).toEqual([expect.objectContaining({ id: run.id, setCount: 0 })])

    expect((await req('POST', '/training/sessions/log', { date: '2999-01-01', activity: 'corsa', durationMin: 30 })).status).toBe(400)
  })

  test('seed catalog is there and searchable', async () => {
    const list = await json<{ name: string }[]>(req('GET', '/training/exercises?q=squat'))
    expect(list.map((e) => e.name)).toContain('Squat con bilanciere')
    expect((await req('POST', '/training/exercises', { name: 'Squat con bilanciere', kind: 'pesi' })).status).toBe(409)
  })

  test('program CRUD keeps day ids on edit; rotation suggests the next day', async () => {
    const squat = exId('Squat con bilanciere')
    const bench = exId('Panca piana con bilanciere')
    const prog = await json<{ id: number; isActive: boolean }>(
      req('POST', '/training/programs', {
        name: 'Full body',
        days: [
          { name: 'A', exercises: [{ exerciseId: squat, sets: 3, repsMin: 6, repsMax: 10 }] },
          { name: 'B', exercises: [{ exerciseId: bench, sets: 3, repsMin: 6, repsMax: 10 }] },
        ],
      }),
    )
    expect(prog.isActive).toBe(true)
    type Full = { days: { id: number; name: string; exercises: { exerciseId: number }[] }[] }
    const full = await json<Full>(req('GET', `/training/programs/${prog.id}`))
    const [a, b] = full.days

    const edited = await json<Full>(
      req('PUT', `/training/programs/${prog.id}`, {
        name: 'Full body',
        days: [
          { id: a!.id, name: 'A2', exercises: [{ exerciseId: squat, sets: 4, repsMin: 5, repsMax: 8 }] },
          { id: b!.id, name: 'B', exercises: [] },
        ],
      }),
    )
    expect(edited.days.map((d) => d.id)).toEqual([a!.id, b!.id])
    expect(edited.days[0]!.name).toBe('A2')

    // 2026-10-27 is a Tuesday; no weekdays set → first day, then rotation after a session on A.
    type Today = { suggestedDayId: number }
    expect((await json<Today>(req('GET', '/training/today/2026-10-27'))).suggestedDayId).toBe(a!.id)
    const opened = await json<{ id: number }>(req('POST', '/training/sessions', { date: '2026-10-27', programDayId: a!.id }))
    // Only looked at (a preview never started): the rotation doesn't move.
    expect((await json<Today>(req('GET', '/training/today/2026-10-29'))).suggestedDayId).toBe(a!.id)
    await req('POST', `/training/sessions/${opened.id}/start`)
    expect((await json<Today>(req('GET', '/training/today/2026-10-29'))).suggestedDayId).toBe(b!.id)
  })

  test('stats: planned sessions prorated to the range (a week, a month)', async () => {
    db.insert(userProfile).values({ birthDate: '1990-01-01', sex: 'm', heightCm: 180, trainingDaysPerWeek: 4 }).run()
    type Planned = { planned: number; plannedPerWeek: number }
    expect(await json<Planned>(req('GET', '/training/stats?from=2026-10-26&to=2026-11-01'))).toMatchObject({ planned: 4, plannedPerWeek: 4 })
    // 30 days × 4 a week / 7 = 17.
    expect(await json<Planned>(req('GET', '/training/stats?from=2026-11-01&to=2026-11-30'))).toMatchObject({ planned: 17, plannedPerWeek: 4 })
  })

  test('session: sets, last time + suggestion, finish estimates kcal and marks a training day', async () => {
    db.insert(bodyWeights).values({ date: '2026-10-20', weightKg: 80 }).run()
    db.insert(userProfile).values({ birthDate: '1990-01-01', sex: 'm', heightCm: 180, sessionMinutes: 60 }).run()
    const base = profileSnapshot().targets!.kcalTarget
    const squat = exId('Squat con bilanciere')
    const prog = await json<{ id: number }>(
      req('POST', '/training/programs', { name: 'P', days: [{ name: 'Gambe', exercises: [{ exerciseId: squat, sets: 2, repsMin: 5, repsMax: 8 }] }] }),
    )
    const dayId = (await json<{ days: { id: number }[] }>(req('GET', `/training/programs/${prog.id}`))).days[0]!.id

    // A program day opens as a preview: no clock until "Inizia" or the first set.
    const s1 = await json<{ id: number; startedAt: string | null }>(req('POST', '/training/sessions', { date: '2026-10-26', programDayId: dayId }))
    expect(s1.startedAt).toBeNull()
    const begun = await json<{ startedAt: string }>(req('POST', `/training/sessions/${s1.id}/start`))
    expect(begun.startedAt).not.toBeNull()
    // Starting again keeps the first time.
    expect((await json<{ startedAt: string }>(req('POST', `/training/sessions/${s1.id}/start`))).startedAt).toBe(begun.startedAt)
    for (const reps of [8, 8]) await req('POST', `/training/sessions/${s1.id}/sets`, { exerciseId: squat, reps, loadKg: 100 })

    // Before finishing: training day with a typical session of the profile (60' of weights at 80 kg = 320).
    type Day = { dayType: string; target: { kcal: number } }
    expect(await json<Day>(req('GET', '/diary/day/2026-10-26'))).toMatchObject({ dayType: 'allenamento', target: { kcal: base + 320 } })

    const done = await json<{ kcalEst: number }>(req('POST', `/training/sessions/${s1.id}/finish`, { durationMin: 45, rpe: 8 }))
    // 45′ of weights at 80 kg, effort 8: MET 5 × 1.18 → 4.9 net × 80 × 0.75 h.
    expect(done.kcalEst).toBe(294)
    // The session's own estimate replaces the typical one.
    expect((await json<Day>(req('GET', '/diary/day/2026-10-26'))).target.kcal).toBe(base + 294)

    const s2 = await json<{ id: number }>(req('POST', '/training/sessions', { date: '2026-10-29', programDayId: dayId }))
    expect((await json<{ session: { startedAt: string | null } }>(req('GET', `/training/sessions/${s2.id}`))).session.startedAt).toBeNull()
    type View = { items: { exercise: { name: string }; last: { date: string } | null; suggestion: { loadKg: number } | null }[] }
    const view = await json<View>(req('GET', `/training/sessions/${s2.id}`))
    expect(view.items[0]).toMatchObject({ exercise: { name: 'Squat con bilanciere' }, last: { date: '2026-10-26' }, suggestion: { loadKg: 105 } })

    type Stats = {
      sessions: { id: number; sets: number }[]
      minutes: number
      setsPerMuscle: Record<string, number>
      records: { name: string; loadKg: number; reps: number; previous: unknown }[]
    }
    const stats = await json<Stats>(req('GET', '/training/stats?from=2026-10-26&to=2026-11-01'))
    expect(stats).toMatchObject({ minutes: 45, setsPerMuscle: { quadricipiti: 2, glutei: 2, core: 2 } })
    expect(stats.sessions).toEqual([expect.objectContaining({ id: s1.id, sets: 2 })])
    // The week's best set is a record: nothing heavier before it.
    expect(stats.records).toEqual([expect.objectContaining({ name: 'Squat con bilanciere', loadKg: 100, reps: 8, previous: null })])
    // The week after, the same lift is no longer a record (nothing beat it).
    expect((await json<Stats>(req('GET', '/training/stats?from=2026-11-02&to=2026-11-08'))).records).toEqual([])

    // Deleting the only session of a day turns it back into a normal day.
    await req('DELETE', `/training/sessions/${s2.id}`)
    expect((await json<Day>(req('GET', '/diary/day/2026-10-29'))).dayType).toBe('normale')
  })

  test('a program day is a preview until "Inizia": not in Oggi, not a training day, replaced by the next one', async () => {
    const squat = exId('Squat con bilanciere')
    const prog = await json<{ id: number }>(
      req('POST', '/training/programs', {
        name: 'P',
        days: [
          { name: 'A', exercises: [{ exerciseId: squat, sets: 2, repsMin: 5, repsMax: 8 }] },
          { name: 'B', exercises: [{ exerciseId: squat, sets: 2, repsMin: 5, repsMax: 8 }] },
        ],
      }),
    )
    const [a, b] = (await json<{ days: { id: number }[] }>(req('GET', `/training/programs/${prog.id}`))).days
    type Today = { sessions: { id: number }[] }
    type Day = { dayType: string }
    const first = await json<{ id: number }>(req('POST', '/training/sessions', { date: '2026-10-27', programDayId: a!.id }))
    expect((await json<Today>(req('GET', '/training/today/2026-10-27'))).sessions).toEqual([])
    expect((await json<Day>(req('GET', '/diary/day/2026-10-27'))).dayType).toBe('normale')
    // Opening another day drops the untouched preview instead of reopening it.
    const second = await json<{ id: number; programDayId: number }>(req('POST', '/training/sessions', { date: '2026-10-27', programDayId: b!.id }))
    expect(second.programDayId).toBe(b!.id)
    expect((await req('GET', `/training/sessions/${first.id}`)).status).toBe(404)
    // "Inizia": now it is today's session and a training day.
    await req('POST', `/training/sessions/${second.id}/start`)
    expect((await json<Today>(req('GET', '/training/today/2026-10-27'))).sessions.map((s) => s.id)).toEqual([second.id])
    expect((await json<Day>(req('GET', '/diary/day/2026-10-27'))).dayType).toBe('allenamento')
    // A started session is reopened, not replaced.
    expect((await json<{ id: number }>(req('POST', '/training/sessions', { date: '2026-10-27', programDayId: a!.id }))).id).toBe(second.id)
  })

  test('incline bench: starts at 30°, the user sets it, a new seed keeps it', async () => {
    const incline = exId('Panca inclinata con manubri')
    const angle = () => db.select().from(exercises).where(eq(exercises.id, incline)).get()!.benchAngle
    expect(angle()).toBe(30)
    expect((await req('PUT', `/training/exercises/${incline}/bench-angle`, { deg: 45 })).status).toBe(200)
    expect(angle()).toBe(45)
    seedExercises(1)
    expect(angle()).toBe(45)
    // Only incline bench exercises have an angle; out of range is refused.
    expect((await req('PUT', `/training/exercises/${exId('Panca con manubri')}/bench-angle`, { deg: 30 })).status).toBe(404)
    expect((await req('PUT', `/training/exercises/${incline}/bench-angle`, { deg: 90 })).status).toBe(400)
  })

  test('offline: changes sent later keep their time and count once when sent twice', async () => {
    const squat = exId('Squat con bilanciere')
    const prog = await json<{ id: number }>(
      req('POST', '/training/programs', { name: 'P', days: [{ name: 'Gambe', exercises: [{ exerciseId: squat, sets: 3, repsMin: 5, repsMax: 8 }] }] }),
    )
    const dayId = (await json<{ days: { id: number }[] }>(req('GET', `/training/programs/${prog.id}`))).days[0]!.id
    const t0 = Date.now() - 2 * 3600_000
    type Session = { id: number; clientId: string | null; startedAt: string | null; finishedAt: string | null }
    const body = { date: '2026-10-26', programDayId: dayId, clientId: 'sess-1' }
    const made = await req('POST', '/training/sessions', body)
    expect(made.status).toBe(201)
    const s = (await made.json()) as Session
    expect(s.clientId).toBe('sess-1')
    // The answer got lost and the phone sends it again: same session, no second one.
    const again = await req('POST', '/training/sessions', body)
    expect(again.status).toBe(200)
    expect(((await again.json()) as Session).id).toBe(s.id)

    // "Inizia", a set and "Termina" tapped two hours ago: those times, not the time they arrive.
    const begun = await json<Session>(req('POST', `/training/sessions/${s.id}/start`, { at: t0 }))
    expect(new Date(begun.startedAt!).getTime()).toBe(Math.floor(t0 / 1000) * 1000)
    const set = { exerciseId: squat, reps: 5, loadKg: 100, plannedExerciseId: squat, clientId: 'set-1', at: t0 + 600_000 }
    const first = await req('POST', `/training/sessions/${s.id}/sets`, set)
    expect(first.status).toBe(201)
    const firstSet = (await first.json()) as { id: number; createdAt: string }
    expect(new Date(firstSet.createdAt).getTime()).toBe(Math.floor((t0 + 600_000) / 1000) * 1000)
    const second = await req('POST', `/training/sessions/${s.id}/sets`, set)
    expect(second.status).toBe(200)
    expect(((await second.json()) as { id: number }).id).toBe(firstSet.id)
    type View = { items: { sets: unknown[] }[] }
    expect((await json<View>(req('GET', `/training/sessions/${s.id}`))).items[0]!.sets).toHaveLength(1)

    const done = await json<Session>(req('POST', `/training/sessions/${s.id}/finish`, { durationMin: 45, at: t0 + 2700_000 }))
    expect(new Date(done.finishedAt!).getTime()).toBe(Math.floor((t0 + 2700_000) / 1000) * 1000)
    // The effort saved afterwards keeps the time the session ended.
    expect((await json<Session>(req('POST', `/training/sessions/${s.id}/finish`, { durationMin: 45, rpe: 7 }))).finishedAt).toBe(done.finishedAt)
    // A time in the future counts as now.
    const later = await json<Session>(req('POST', '/training/sessions', { date: '2026-10-27', programDayId: dayId, clientId: 'sess-2' }))
    const laterBegun = await json<Session>(req('POST', `/training/sessions/${later.id}/start`, { at: Date.now() + 3600_000 }))
    expect(new Date(laterBegun.startedAt!).getTime()).toBeLessThanOrEqual(Date.now())
  })

  test('offline pack: catalog, active program, equipment and the last time of every exercise', async () => {
    const squat = exId('Squat con bilanciere')
    const bench = exId('Panca piana con bilanciere')
    const prog = await json<{ id: number }>(
      req('POST', '/training/programs', { name: 'P', days: [{ name: 'A', exercises: [{ exerciseId: squat, sets: 3, repsMin: 5, repsMax: 8 }] }] }),
    )
    const dayId = (await json<{ days: { id: number }[] }>(req('GET', `/training/programs/${prog.id}`))).days[0]!.id
    const old = await json<{ id: number }>(req('POST', '/training/sessions', { date: '2026-10-20', programDayId: dayId }))
    await req('POST', `/training/sessions/${old.id}/sets`, { exerciseId: squat, reps: 5, loadKg: 90 })
    await req('POST', `/training/sessions/${old.id}/finish`, { durationMin: 40, rpe: 8 })
    const recent = await json<{ id: number }>(req('POST', '/training/sessions', { date: '2026-10-22', programDayId: dayId }))
    for (const loadKg of [100, 102.5]) await req('POST', `/training/sessions/${recent.id}/sets`, { exerciseId: squat, reps: 5, loadKg })
    await req('POST', `/training/sessions/${recent.id}/sets`, { exerciseId: bench, reps: 8, loadKg: 60 })

    type Pack = {
      exercises: { id: number }[]
      program: { days: { name: string }[] } | null
      last: Record<string, { date: string; sets: { loadKg: number }[] }>
      weekKm: number
    }
    const pack = await json<Pack>(req('GET', '/training/offline/2026-10-24'))
    expect(pack.exercises.some((e) => e.id === squat)).toBe(true)
    expect(pack.program?.days.map((d) => d.name)).toEqual(['A'])
    // The latest session with the exercise, only its own sets.
    expect(pack.last[String(squat)]).toMatchObject({ date: '2026-10-22', sets: [{ loadKg: 100 }, { loadKg: 102.5 }] })
    expect(pack.last[String(bench)]!.sets).toHaveLength(1)
    expect(pack.weekKm).toBe(0)
  })

  test('program list: active first, each with its days in order and the exercises of the middle version', async () => {
    const squat = exId('Squat con bilanciere')
    const bench = exId('Panca piana con bilanciere')
    const first = await json<{ id: number }>(
      req('POST', '/training/programs', { name: 'Vecchia', days: [{ name: 'X', exercises: [{ exerciseId: squat, sets: 3, repsMin: 5, repsMax: 8 }] }] }),
    )
    const second = await json<{ id: number }>(
      req('POST', '/training/programs', {
        name: 'Nuova',
        days: [
          {
            name: 'A',
            weekday: 1,
            exercises: [
              { exerciseId: squat, sets: 3, repsMin: 5, repsMax: 8 },
              // Only in the long version: not counted.
              { exerciseId: bench, sets: 3, repsMin: 5, repsMax: 8, minLevel: 3, maxLevel: 3 },
            ],
          },
          { name: 'B', weekday: 4, exercises: [] },
        ],
      }),
    )
    await req('POST', `/training/programs/${second.id}/activate`)
    type List = { id: number; name: string; isActive: boolean; days: { name: string; weekday: number | null; exercises: number }[] }[]
    const list = await json<List>(req('GET', '/training/programs'))
    expect(list.map((p) => [p.name, p.isActive])).toEqual([
      ['Nuova', true],
      ['Vecchia', false],
    ])
    expect(list[0]!.days).toEqual([
      expect.objectContaining({ name: 'A', weekday: 1, exercises: 1 }),
      expect.objectContaining({ name: 'B', weekday: 4, exercises: 0 }),
    ])
    expect(list.find((p) => p.id === first.id)!.days).toEqual([expect.objectContaining({ name: 'X', exercises: 1 })])
  })

  test('activating a program dates it: the new one starts today, the old one ends today; weeks change alone', async () => {
    const squat = exId('Squat con bilanciere')
    const day = [{ name: 'A', exercises: [{ exerciseId: squat, sets: 3, repsMin: 5, repsMax: 8 }] }]
    const old = await json<{ id: number; activeSince: string | null }>(req('POST', '/training/programs', { name: 'Vecchia', weeks: 8, days: day }))
    const today = serverToday()
    expect(old.activeSince).toBe(today)
    const next = await json<{ id: number; activeSince: string | null }>(req('POST', '/training/programs', { name: 'Nuova', days: day }))
    expect(next.activeSince).toBeNull()
    await req('POST', `/training/programs/${next.id}/activate`)
    type Row = { id: number; isActive: boolean; activeSince: string | null; activeUntil: string | null; weeks: number | null }
    const rows = await json<Row[]>(req('GET', '/training/programs'))
    expect(rows.find((p) => p.id === next.id)).toMatchObject({ isActive: true, activeSince: today, activeUntil: null })
    expect(rows.find((p) => p.id === old.id)).toMatchObject({ isActive: false, activeSince: today, activeUntil: today })

    expect((await req('PUT', `/training/programs/${next.id}/weeks`, { weeks: 10 })).status).toBe(200)
    const after = await json<Row[]>(req('GET', '/training/programs'))
    expect(after.find((p) => p.id === next.id)).toMatchObject({ weeks: 10, isActive: true, activeSince: today })
  })

  test('today: each program day carries how it was done last time (version and place)', async () => {
    const squat = exId('Squat con bilanciere')
    const prog = await json<{ id: number }>(
      req('POST', '/training/programs', {
        name: 'P',
        days: [
          { name: 'A', exercises: [{ exerciseId: squat, sets: 3, repsMin: 5, repsMax: 8 }] },
          { name: 'B', exercises: [{ exerciseId: squat, sets: 3, repsMin: 5, repsMax: 8 }] },
        ],
      }),
    )
    const [a, b] = (await json<{ days: { id: number }[] }>(req('GET', `/training/programs/${prog.id}`))).days
    const done = async (date: string, level: number, place: string) => {
      const s = await json<{ id: number }>(req('POST', '/training/sessions', { date, programDayId: a!.id, level, place }))
      await req('POST', `/training/sessions/${s.id}/finish`, { durationMin: 40 })
    }
    await done('2026-10-20', 3, 'casa')
    await done('2026-10-22', 1, 'palestra')
    // Opened and never finished: not a "last time".
    await req('POST', '/training/sessions', { date: '2026-10-23', programDayId: a!.id, level: 2, place: 'casa' })
    type Today = { lastSetup: Record<string, { date: string; level: number; place: string | null }> }
    const today = await json<Today>(req('GET', '/training/today/2026-10-24'))
    expect(today.lastSetup[String(a!.id)]).toEqual({ date: '2026-10-22', level: 1, place: 'palestra' })
    expect(today.lastSetup[String(b!.id)]).toBeUndefined()
    // Seen from before the latest one: the one before.
    expect((await json<Today>(req('GET', '/training/today/2026-10-21'))).lastSetup[String(a!.id)]).toMatchObject({ level: 3, place: 'casa' })
  })

  test('validation', async () => {
    expect((await req('POST', '/training/programs', { name: 'X', days: [] })).status).toBe(400)
    expect((await req('POST', '/training/programs', { name: 'X', days: [{ name: 'A', exercises: [{ exerciseId: 999999 }] }] })).status).toBe(400)
    expect((await req('POST', '/training/sessions', { date: '2026-10-26', programDayId: 999999 })).status).toBe(404)
  })
})

import { alternativesFor, levelMinutes, resolveDay, resolveExercise, withoutIds } from '@/shared/training'

describe('versions, places and alternatives', () => {
  test('level budgets from the minutes of a normal session', () => {
    expect(levelMinutes(60)).toEqual({ 1: 35, 2: 60, 3: 90 })
    expect(levelMinutes(30)).toEqual({ 1: 20, 2: 30, 3: 45 })
  })

  test('alternatives share the movement pattern and fit the equipment', () => {
    const all = db.select().from(exercises).where(eq(exercises.userId, 1)).all()
    const squat = all.find((e) => e.name === 'Squat con bilanciere')!
    const home = new Set(['manubri'])
    expect(alternativesFor(squat, all, home).map((e) => e.name)).toEqual(['Goblet squat', 'Squat a corpo libero', 'Wall sit'])
    expect(resolveExercise(squat, all, home)).toMatchObject({ exercise: { name: 'Goblet squat' }, substituted: true })
    // Gym: everything is available, nothing to swap.
    expect(resolveExercise(squat, all, null)).toMatchObject({ exercise: { name: 'Squat con bilanciere' }, substituted: false })
  })

  test('a day at one place does not repeat the same substitute when another exists', () => {
    const all = db.select().from(exercises).where(eq(exercises.userId, 1)).all()
    const pick = (n: string) => all.find((e) => e.name === n)!
    // Outdoors with nothing: two pressing lifts become two different push-up variants…
    const day = resolveDay([pick('Panca piana con bilanciere'), pick('Panca con manubri'), pick('Plank')], all, new Set())
    const [first, second, third] = day.map((r) => r.exercise.name)
    expect(first).toBe('Piegamenti')
    expect(second).toStartWith('Piegamenti ')
    expect(third).toBe('Plank')
    // …while a pattern with a single option repeats it rather than leaving a hole.
    const squats = resolveDay([pick('Squat con bilanciere'), pick('Leg press')], all, new Set())
    expect(squats.map((r) => r.exercise.name)).toEqual(['Squat a corpo libero', 'Squat a corpo libero'])
    // A mat is not required: plank stays itself.
    expect(day[2]).toMatchObject({ substituted: false, missing: false })
  })

  test('a session shows only its version, swaps for the place, and honours a manual swap', async () => {
    db.insert(userProfile)
      .values({ birthDate: '1990-01-01', sex: 'm', heightCm: 180, trainingPlaces: ['palestra', 'casa'], equipmentByPlace: { casa: ['manubri'] } })
      .run()
    const squat = exId('Squat con bilanciere')
    const curl = exId('Curl con manubri')
    const prog = await json<{ id: number }>(
      req('POST', '/training/programs', {
        name: 'P',
        days: [
          {
            name: 'A',
            exercises: [
              { exerciseId: squat, sets: 3, repsMin: 6, repsMax: 8 },
              { exerciseId: curl, sets: 2, repsMin: 10, repsMax: 12, minLevel: 3, maxLevel: 3 },
            ],
          },
        ],
      }),
    )
    const dayId = (await json<{ days: { id: number }[] }>(req('GET', `/training/programs/${prog.id}`))).days[0]!.id
    type View = { items: { exercise: { id: number; name: string }; original: { name: string } | null; alternatives: { id: number; name: string }[] }[] }

    // Short version at home: no curl, squat swapped for its home alternative.
    const short = await json<{ id: number }>(req('POST', '/training/sessions', { date: '2026-10-26', programDayId: dayId, level: 1, place: 'casa' }))
    let view = await json<View>(req('GET', `/training/sessions/${short.id}`))
    expect(view.items.map((i) => i.exercise.name)).toEqual(['Goblet squat'])
    expect(view.items[0]!.original?.name).toBe('Squat con bilanciere')

    // Manual swap to another alternative, then back to the plan's choice.
    const bodyweight = view.items[0]!.alternatives.find((a) => a.name === 'Squat a corpo libero')!
    await req('PUT', `/training/sessions/${short.id}/swap`, { plannedExerciseId: squat, exerciseId: bodyweight.id })
    view = await json<View>(req('GET', `/training/sessions/${short.id}`))
    expect(view.items[0]!.exercise.name).toBe('Squat a corpo libero')

    // While today's session is open (started), starting again reopens it instead of creating another.
    await req('POST', `/training/sessions/${short.id}/start`)
    const again = await json<{ id: number }>(req('POST', '/training/sessions', { date: '2026-10-26', programDayId: dayId, level: 3, place: 'palestra' }))
    expect(again.id).toBe(short.id)
    const today = await json<{ sessions: { id: number; setCount: number }[] }>(req('GET', '/training/today/2026-10-26'))
    expect(today.sessions).toEqual([expect.objectContaining({ id: short.id, setCount: 0 })])

    // Long version at the gym: both, as planned.
    const long = await json<{ id: number }>(req('POST', '/training/sessions', { date: '2026-10-27', programDayId: dayId, level: 3, place: 'palestra' }))
    view = await json<View>(req('GET', `/training/sessions/${long.id}`))
    expect(view.items.map((i) => i.exercise.name)).toEqual(['Squat con bilanciere', 'Curl con manubri'])
    db.delete(userProfile).run()
  })

  test('a swap to an exercise already done today starts fresh: sets count per program slot', async () => {
    const press = exId('Panca piana con bilanciere')
    const pike = exId('Pike push-up')
    const pushup = exId('Piegamenti')
    const prog = await json<{ id: number }>(
      req('POST', '/training/programs', {
        name: 'P',
        days: [
          {
            name: 'A',
            exercises: [
              { exerciseId: press, sets: 2, repsMin: 8, repsMax: 10 },
              { exerciseId: pike, sets: 2, repsMin: 6, repsMax: 8 },
            ],
          },
        ],
      }),
    )
    const dayId = (await json<{ days: { id: number }[] }>(req('GET', `/training/programs/${prog.id}`))).days[0]!.id
    const s = await json<{ id: number }>(req('POST', '/training/sessions', { date: '2026-10-26', programDayId: dayId, place: 'palestra' }))
    type View = { items: { target: { exerciseId: number } | null; exercise: { name: string; notes: string | null }; sets: unknown[] }[] }

    // Push-ups done as the bench slot (swapped), two sets.
    await req('PUT', `/training/sessions/${s.id}/swap`, { plannedExerciseId: press, exerciseId: pushup })
    for (let i = 0; i < 2; i++) await req('POST', `/training/sessions/${s.id}/sets`, { exerciseId: pushup, reps: 10, plannedExerciseId: press })
    // Then the pike slot is swapped to push-ups too: a new card with no sets, not "already done".
    await req('PUT', `/training/sessions/${s.id}/swap`, { plannedExerciseId: pike, exerciseId: pushup })
    let view = await json<View>(req('GET', `/training/sessions/${s.id}`))
    expect(view.items.map((i) => [i.exercise.name, i.sets.length])).toEqual([
      ['Piegamenti', 2],
      ['Piegamenti', 0],
    ])
    await req('POST', `/training/sessions/${s.id}/sets`, { exerciseId: pushup, reps: 8, plannedExerciseId: pike })
    view = await json<View>(req('GET', `/training/sessions/${s.id}`))
    expect(view.items.map((i) => i.sets.length)).toEqual([2, 1])

    // Off-plan push-ups (no slot) get their own card.
    await req('POST', `/training/sessions/${s.id}/sets`, { exerciseId: pushup, reps: 12, plannedExerciseId: 0 })
    view = await json<View>(req('GET', `/training/sessions/${s.id}`))
    expect(view.items.map((i) => [i.target ? 'piano' : 'extra', i.sets.length])).toEqual([
      ['piano', 2],
      ['piano', 1],
      ['extra', 1],
    ])
  })

  test('exercises without photos carry how-to notes; push-up variants are in the catalog', async () => {
    const all = await json<{ name: string; media: string | null; notes: string | null }[]>(req('GET', '/training/exercises?q=piegamenti'))
    expect(all.map((e) => e.name)).toEqual(expect.arrayContaining(['Piegamenti a braccia larghe', 'Piegamenti a diamante', 'Piegamenti con piedi rialzati']))
    const pike = db.select().from(exercises).where(eq(exercises.name, 'Pike push-up')).get()!
    expect(pike.media).toBeNull()
    expect(pike.notes).toContain('V rovesciata')
    const sided = db
      .select()
      .from(exercises)
      .all()
      .filter((e) => e.sided)
      .map((e) => e.name)
    expect(sided).toEqual(expect.arrayContaining(['Plank laterale', 'Affondi', 'Squat bulgaro']))
    expect(sided).not.toContain('Plank')
  })
})

describe('reps set by set and ramp-up sets', () => {
  test('a pyramid keeps sets and range in step; each set has its own reps', () => {
    expect(setReps({ sets: 4, repsMin: 1, repsMax: 1, repsBySet: [12, 10, 8] })).toMatchObject({ sets: 3, repsMin: 8, repsMax: 12 })
    expect(setReps({ sets: 3, repsMin: 8, repsMax: 12, repsBySet: [10] })).toEqual({ sets: 3, repsMin: 8, repsMax: 12, repsBySet: null })
    const pyr = { repsMin: 4, repsMax: 8, repsBySet: [8, 6, 6, 4] }
    expect([1, 2, 3, 4, 5].map((n) => repsForSet(pyr, n))).toEqual([8, 6, 6, 4, 4])
    expect(repsForSet({ repsMin: 8, repsMax: 12 }, 2)).toBe(12)
  })

  test('progression set against set: every set at its reps → each load up', () => {
    const t = { sets: 3, repsMin: 8, repsMax: 12, targetLoadKg: null, repsBySet: [12, 10, 8] }
    const done = [
      { reps: 12, loadKg: 20 },
      { reps: 10, loadKg: 22.5 },
      { reps: 8, loadKg: 25 },
    ]
    expect(progression('pesi', false, t, done)).toMatchObject({
      reps: 12,
      loadsBySet: [22.5, 25, 27.5],
      note: { code: 'pyr_up', scheme: '12-10-8', step: 2.5 },
    })
    // One set short: the same loads, and what unlocks the step.
    const short = [done[0]!, done[1]!, { reps: 7, loadKg: 25 }]
    expect(progression('pesi', false, t, short)).toMatchObject({ loadsBySet: [20, 22.5, 25], note: { code: 'pyr_same', step: 2.5 } })
    // At the limit: consolidate.
    expect(progression('pesi', false, t, done, false, 9)).toMatchObject({ loadsBySet: [20, 22.5, 25], note: { code: 'pyr_hard' } })
    // A plain range is untouched: all sets at 8 of 8–12 is not enough.
    expect(progression('pesi', false, { ...t, repsBySet: null }, done).note.code).toBe('load_same')
    expect(progression('corpo_libero', false, t, [{ reps: 12, loadKg: null }]).note).toEqual({ code: 'pyr_target', scheme: '12-10-8' })
  })

  test('ramp-up sets climb towards the working load', () => {
    expect(warmupLadder(2, 100)).toEqual([
      { reps: 8, loadKg: 50 },
      { reps: 4, loadKg: 75 },
    ])
    expect(warmupLadder(3, 61)).toEqual([
      { reps: 8, loadKg: 25 },
      { reps: 5, loadKg: 37.5 },
      { reps: 3, loadKg: 50 },
    ])
    // No load yet: the reps only.
    expect(warmupLadder(1, null)).toEqual([{ reps: 8, loadKg: null }])
    expect(warmupLadder(0, 100)).toEqual([])
  })

  test("a pyramid in a program and in the session; today's change of reps makes it a plain range", async () => {
    const bench = exId('Panca piana con bilanciere')
    const prog = await json<{ id: number }>(
      req('POST', '/training/programs', {
        name: 'PT',
        days: [{ name: 'A', exercises: [{ exerciseId: bench, sets: 2, repsMin: 5, repsMax: 5, repsBySet: [8, 6, 6, 4], warmupSets: 2 }] }],
      }),
    )
    type Row = { id: number; exerciseId: number; sets: number; repsMin: number; repsMax: number; repsBySet: number[] | null; warmupSets: number | null }
    const full = await json<{ days: { id: number; exercises: Row[] }[] }>(req('GET', `/training/programs/${prog.id}`))
    expect(full.days[0]!.exercises[0]).toMatchObject({ sets: 4, repsMin: 4, repsMax: 8, repsBySet: [8, 6, 6, 4], warmupSets: 2 })

    const s1 = await json<{ id: number }>(req('POST', '/training/sessions', { date: '2026-10-26', programDayId: full.days[0]!.id }))
    for (const [reps, loadKg] of [
      [8, 60],
      [6, 65],
      [6, 65],
      [4, 70],
    ])
      await req('POST', `/training/sessions/${s1.id}/sets`, { exerciseId: bench, reps, loadKg })
    await req('POST', `/training/sessions/${s1.id}/finish`, { durationMin: 40, rpe: 7 })

    const s2 = await json<{ id: number }>(req('POST', '/training/sessions', { date: '2026-10-29', programDayId: full.days[0]!.id }))
    type View = {
      items: { target: { repsBySet: number[] | null; warmupSets: number | null }; suggestion: { loadsBySet?: number[]; note: { code: string } } }[]
    }
    const view = await json<View>(req('GET', `/training/sessions/${s2.id}`))
    // Compound: +5% of 70 rounded = 2.5 kg on each set.
    expect(view.items[0]).toMatchObject({
      target: { repsBySet: [8, 6, 6, 4], warmupSets: 2 },
      suggestion: { loadsBySet: [62.5, 67.5, 67.5, 72.5], note: { code: 'pyr_up' } },
    })

    // The session coach sets today's reps: a plain 3 × 5 for today only.
    db.update(workoutSessions)
      .set({ targets: { [String(bench)]: { sets: 3, repsMin: 5, repsMax: 5 } } })
      .where(eq(workoutSessions.id, s2.id))
      .run()
    const changed = await json<View>(req('GET', `/training/sessions/${s2.id}`))
    expect(changed.items[0]!.target).toMatchObject({ repsBySet: null, warmupSets: 2 })
  })
})

describe('supersets', () => {
  test('rows chained to the next make one superset; a version that leaves a row out breaks the pair', () => {
    const r = (supersetWithNext: boolean, position: number) => ({ supersetWithNext, position })
    expect(supersetGroups([r(false, 0), r(true, 1), r(false, 2), r(false, 3)])).toEqual([null, [1, 2], [1, 2], null])
    // Three in a row: a giant set.
    expect(supersetGroups([r(true, 0), r(true, 1), r(false, 2)])).toEqual([
      [0, 2],
      [0, 2],
      [0, 2],
    ])
    // Row 1 is not in this version: 0 does not pair with 2.
    expect(supersetGroups([r(true, 0), r(false, 2)])).toEqual([null, null])
    // An off-plan card never pairs; the last row has no partner.
    expect(supersetGroups([r(true, 0), null])).toEqual([null, null])
    expect(supersetGroups([r(true, 0)])).toEqual([null])
  })

  test('a set leads to the partner, then rest and the next round, then out', () => {
    const left = (sets: Record<number, number>) => (k: number) => (sets[k] ?? 0) > 0
    // A then B, 3 rounds: after A → B; after B (A has sets left) → rest, back to A.
    expect(supersetStep([0, 1], 0, left({ 0: 2, 1: 3 }))).toEqual({ to: 'partner', at: 1 })
    expect(supersetStep([0, 1], 1, left({ 0: 2, 1: 2 }))).toEqual({ to: 'round', at: 0 })
    // B has a set more than A: the last round is B alone.
    expect(supersetStep([0, 1], 1, left({ 0: 0, 1: 1 }))).toEqual({ to: 'round', at: 1 })
    expect(supersetStep([0, 1], 1, left({}))).toEqual({ to: 'done' })
  })

  test('the rest comes after the round: a paired row rests nothing in the estimate', () => {
    const kinds = new Map([
      [1, 'pesi'],
      [2, 'pesi'],
    ])
    const day = (paired: boolean) => ({
      exercises: [
        { exerciseId: 1, sets: 3, restSec: 60, supersetWithNext: paired },
        { exerciseId: 2, sets: 3, restSec: 60 },
      ],
    })
    expect(estimateMinutes(day(false), kinds) - estimateMinutes(day(true), kinds)).toBe(3)
  })

  test('saved with the program; the last row of a day pairs with nothing', async () => {
    const a = exId('Croci con manubri')
    const b = exId('Pushdown ai cavi')
    const prog = await json<{ id: number }>(
      req('POST', '/training/programs', {
        name: 'SS',
        days: [
          {
            name: 'A',
            exercises: [
              { exerciseId: a, sets: 3, repsMin: 12, repsMax: 12, supersetWithNext: true },
              { exerciseId: b, sets: 3, repsMin: 12, repsMax: 12, supersetWithNext: true },
            ],
          },
        ],
      }),
    )
    const full = await json<{ days: { exercises: { supersetWithNext: boolean }[] }[] }>(req('GET', `/training/programs/${prog.id}`))
    expect(full.days[0]!.exercises.map((e) => e.supersetWithNext)).toEqual([true, false])
  })
})

describe('withoutIds', () => {
  test('drops the ids the coach writes into notes', () => {
    expect(withoutIds('Se manca bilanciere: usa Rematore con manubrio (id 12)')).toBe('Se manca bilanciere: usa Rematore con manubrio')
    expect(withoutIds('Alternativa: Lat machine (ID: 7), schiena dritta')).toBe('Alternativa: Lat machine, schiena dritta')
    expect(withoutIds('[id 3]')).toBeNull()
    expect(withoutIds('Panca a 30°, 2 serie di riscaldamento')).toBe('Panca a 30°, 2 serie di riscaldamento')
  })
})

test('withoutIds: slots too', () => {
  expect(withoutIds('Il Pullover è già stato fatto all’inizio (slot 31) come trazione verticale.')).toBe(
    'Il Pullover è già stato fatto all’inizio come trazione verticale.',
  )
})
