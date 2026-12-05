import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, like, lt, lte, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { EXERCISE_KINDS, TRAINING_PLACES, exercises, programDays, programExercises, trainingPrograms, workoutSessions, workoutSets } from '../db/schema'
import { touchDay } from '../diary'
import { currentWeight, getProfile, serverToday } from '../profile'
import { kmBetween, sessionView } from '../session-view'
import {
  activateProgram,
  activeProgramId,
  createProgram,
  lastPerformances,
  loadProgram,
  missingExercises,
  programInput,
  suggestedDay,
  writeDays,
} from '../training'
import { addDays, daysIn, mondayOf } from '../../shared/nutrition'
import { estimateMinutes, levelMinutes, oneRepMax, ACTIVITY_IDS, activityOf, fatigueAlert, sessionKcal, type ExerciseKind } from '../../shared/training'
import { uid } from '../auth/user'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const idParam = z.object({ id: z.coerce.number().int().positive() })
const optNum = z.number().min(0).nullish()

const exerciseInput = z.object({
  name: z.string().trim().min(1),
  kind: z.enum(EXERCISE_KINDS),
  compound: z.boolean().default(false),
  pattern: z.string().trim().max(40).nullish(),
  muscles: z.array(z.string().trim().min(1)).default([]),
  equipment: z.array(z.string().trim().min(1)).default([]),
  notes: z.string().trim().max(1000).nullish(),
})

const setInput = z.object({
  exerciseId: z.number().int().positive(),
  reps: z.number().int().min(0).max(600).nullish(),
  loadKg: optNum,
  durationMin: optNum,
  distanceKm: optNum,
  avgHr: z.number().int().min(30).max(240).nullish(),
  // Program slot the set belongs to (see workout_sets.planned_exercise_id); 0 = off-plan.
  plannedExerciseId: z.number().int().min(0).nullish(),
  clientId: z.string().min(1).max(64).nullish(),
  at: z.number().int().positive().nullish(),
})

// Changes made on the phone with no connection arrive later with the time they were made (ms):
// that time counts, never one in the future.
const when = (at?: number | null) => new Date(Math.min(at ?? Date.now(), Date.now()))
const atInput = z.object({ at: z.number().int().positive().nullish() })

const mineProgram = (id: number) => and(eq(trainingPrograms.userId, uid()), eq(trainingPrograms.id, id))
const mineSession = (id: number) => and(eq(workoutSessions.userId, uid()), eq(workoutSessions.id, id))

// The training begins ("Inizia", or a first set with the warm-up skipped): the clock starts once,
// and only now the day becomes a training day. Until then a program day is only a preview.
function startSession(id: number, at?: number | null) {
  return db.transaction((tx) => {
    const session = tx.select().from(workoutSessions).where(mineSession(id)).get()
    if (!session || session.startedAt) return session
    const started = tx
      .update(workoutSessions)
      .set({ startedAt: when(at), updatedAt: sql`(unixepoch())` })
      .where(mineSession(id))
      .returning()
      .get()!
    touchDay(tx, session.date, 'allenamento')
    return started
  })
}

const activate = (id: number) => db.transaction((tx) => activateProgram(tx, id))

// Estimated kcal of a session from its sets: the dominant kind, km for runs; activities without
// precise data (a walk without km, an old padel match) use the activity's own MET. Null without a weight.
function estimateKcal(sessionId: number, activityId: string | null, durationMin: number, rpe: number | null | undefined) {
  const sets = db
    .select({ kind: exercises.kind, distanceKm: workoutSets.distanceKm })
    .from(workoutSets)
    .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
    .where(eq(workoutSets.sessionId, sessionId))
    .all()
  const count = new Map<ExerciseKind, number>()
  for (const s of sets) count.set(s.kind, (count.get(s.kind) ?? 0) + 1)
  const kind = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'pesi'
  const km = sets.reduce((sum, s) => sum + (s.distanceKm ?? 0), 0)
  const weight = currentWeight()
  const activity = activityOf(activityId)
  const useActivity = activity && (!sets.length || (kind === 'cardio' && !km))
  return weight ? sessionKcal(kind, durationMin, weight.weightKg, km || null, rpe, useActivity ? activity.met : undefined) : null
}

export const trainingRoutes = new Hono()
  // --- exercise catalog
  .get(
    '/exercises',
    zValidator(
      'query',
      z.object({
        q: z.string().optional(),
        kind: z.enum(EXERCISE_KINDS).optional(),
      }),
    ),
    (c) => {
      const { q, kind } = c.req.valid('query')
      return c.json(
        db
          .select()
          .from(exercises)
          .where(and(eq(exercises.userId, uid()), q?.trim() ? like(exercises.name, `%${q.trim()}%`) : undefined, kind ? eq(exercises.kind, kind) : undefined))
          .orderBy(asc(exercises.name))
          .all(),
      )
    },
  )
  // The back rest angle of an incline bench exercise, as set on the user's bench.
  .put('/exercises/:id/bench-angle', zValidator('param', idParam), zValidator('json', z.object({ deg: z.number().int().min(5).max(85) })), (c) => {
    const { id } = c.req.valid('param')
    const updated = db
      .update(exercises)
      .set({ benchAngle: c.req.valid('json').deg, updatedAt: sql`(unixepoch())` })
      .where(and(eq(exercises.userId, uid()), eq(exercises.id, id), isNotNull(exercises.benchAngle)))
      .returning({ id: exercises.id })
      .get()
    return updated ? c.json({ ok: true }, 200) : c.json({ error: 'not_found' }, 404)
  })
  .post('/exercises', zValidator('json', exerciseInput), (c) => {
    const input = c.req.valid('json')
    const clash = db
      .select({ id: exercises.id })
      .from(exercises)
      .where(and(eq(exercises.userId, uid()), eq(exercises.name, input.name)))
      .get()
    if (clash) return c.json({ error: 'exercise_exists' }, 409)
    return c.json(
      db
        .insert(exercises)
        .values({ ...input, userId: uid() })
        .returning()
        .get(),
      201,
    )
  })

  // --- programs
  // The programs, active first, each with its days in order and how many exercises the middle version has.
  .get('/programs', (c) => {
    const programs = db
      .select()
      .from(trainingPrograms)
      .where(eq(trainingPrograms.userId, uid()))
      // The active one, then the most recently used (never-used ones last, newest first).
      .orderBy(desc(trainingPrograms.isActive), desc(trainingPrograms.activeUntil), desc(trainingPrograms.updatedAt))
      .all()
    const days = db
      .select({
        id: programDays.id,
        programId: programDays.programId,
        name: programDays.name,
        weekday: programDays.weekday,
        exercises: sql<number>`count(${programExercises.id})`,
      })
      .from(programDays)
      .leftJoin(programExercises, and(eq(programExercises.dayId, programDays.id), lte(programExercises.minLevel, 2), gte(programExercises.maxLevel, 2)))
      .where(eq(programDays.userId, uid()))
      .groupBy(programDays.id)
      .orderBy(asc(programDays.position), asc(programDays.id))
      .all()
    return c.json(programs.map((p) => ({ ...p, days: days.filter((d) => d.programId === p.id).map(({ programId: _, ...d }) => d) })))
  })
  .get('/programs/:id', zValidator('param', idParam), (c) => {
    const full = loadProgram(c.req.valid('param').id)
    return full ? c.json(full, 200) : c.json({ error: 'not_found' }, 404)
  })
  .post('/programs', zValidator('json', programInput), (c) => {
    const input = c.req.valid('json')
    if (missingExercises(input.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)))) return c.json({ error: 'exercise_not_found' }, 400)
    return c.json(createProgram(input), 201)
  })
  .put('/programs/:id', zValidator('param', idParam), zValidator('json', programInput), (c) => {
    const { id } = c.req.valid('param')
    const { days, ...rest } = c.req.valid('json')
    if (!db.select({ id: trainingPrograms.id }).from(trainingPrograms).where(mineProgram(id)).get()) return c.json({ error: 'not_found' }, 404)
    if (missingExercises(days.flatMap((d) => d.exercises.map((e) => e.exerciseId)))) return c.json({ error: 'exercise_not_found' }, 400)
    db.transaction((tx) => {
      tx.update(trainingPrograms)
        .set({ ...rest, updatedAt: sql`(unixepoch())` })
        .where(mineProgram(id))
        .run()
      writeDays(tx, id, days)
    })
    return c.json(loadProgram(id), 200)
  })
  // Only how many weeks it lasts ("+2 settimane" when it has ended), without sending the whole program.
  .put('/programs/:id/weeks', zValidator('param', idParam), zValidator('json', z.object({ weeks: z.number().int().min(1).max(52).nullable() })), (c) => {
    const row = db
      .update(trainingPrograms)
      .set({ weeks: c.req.valid('json').weeks, updatedAt: sql`(unixepoch())` })
      .where(mineProgram(c.req.valid('param').id))
      .returning({ id: trainingPrograms.id })
      .get()
    return row ? c.json({ ok: true }, 200) : c.json({ error: 'not_found' }, 404)
  })
  .post('/programs/:id/activate', zValidator('param', idParam), (c) => {
    const { id } = c.req.valid('param')
    if (!db.select({ id: trainingPrograms.id }).from(trainingPrograms).where(mineProgram(id)).get()) return c.json({ error: 'not_found' }, 404)
    activate(id)
    return c.json({ ok: true }, 200)
  })
  .delete('/programs/:id', zValidator('param', idParam), (c) => {
    const row = db
      .delete(trainingPrograms)
      .where(mineProgram(c.req.valid('param').id))
      .returning()
      .get()
    return row ? c.json({ ok: true }, 200) : c.json({ error: 'not_found' }, 404)
  })

  // --- today: active program, suggested day, sessions already logged
  .get('/today/:date', zValidator('param', z.object({ date: isoDate })), (c) => {
    const { date } = c.req.valid('param')
    const programId = activeProgramId()
    const program = programId ? loadProgram(programId) : null
    // Today's sessions with how many sets they hold (the in-progress card shows it).
    const sessions = db
      .select({ session: workoutSessions, setCount: sql<number>`count(${workoutSets.id})` })
      .from(workoutSessions)
      .leftJoin(workoutSets, eq(workoutSets.sessionId, workoutSessions.id))
      // A preview never started is not a session yet: Oggi still offers the day.
      .where(and(eq(workoutSessions.userId, uid()), eq(workoutSessions.date, date), isNotNull(workoutSessions.startedAt)))
      .groupBy(workoutSessions.id)
      .orderBy(asc(workoutSessions.id))
      .all()
      .map(({ session, setCount }) => ({ ...session, setCount }))
    // This week's finished sessions (Monday to Sunday): the week strip marks the days done.
    const monday = mondayOf(date)
    const week = db
      .select({
        id: workoutSessions.id,
        date: workoutSessions.date,
        programDayId: workoutSessions.programDayId,
        label: workoutSessions.label,
        activity: workoutSessions.activity,
        durationMin: workoutSessions.durationMin,
        rpe: workoutSessions.rpe,
        kcalEst: workoutSessions.kcalEst,
        km: sql<number>`round(coalesce(sum(${workoutSets.distanceKm}), 0), 1)`,
        // Strength sets only: cardio is one continuous effort, not sets.
        setCount: sql<number>`coalesce(sum(case when ${exercises.kind} = 'cardio' then 0 when ${workoutSets.id} is null then 0 else 1 end), 0)`,
      })
      .from(workoutSessions)
      .leftJoin(workoutSets, eq(workoutSets.sessionId, workoutSessions.id))
      .leftJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
      .where(
        and(
          eq(workoutSessions.userId, uid()),
          gte(workoutSessions.date, monday),
          lte(workoutSessions.date, addDays(monday, 6)),
          isNotNull(workoutSessions.finishedAt),
        ),
      )
      .groupBy(workoutSessions.id)
      .orderBy(asc(workoutSessions.date), asc(workoutSessions.id))
      .all()
    const recent = db
      .select()
      .from(workoutSessions)
      .where(and(eq(workoutSessions.userId, uid()), lte(workoutSessions.date, date)))
      .orderBy(desc(workoutSessions.date), desc(workoutSessions.id))
      .limit(10)
      .all()
    // What each recent session held: sets, distinct exercises, kg lifted, km. Cardio is one
    // continuous effort, not sets: only strength sets are counted.
    const totals = new Map(
      (recent.length
        ? db
            .select({
              sessionId: workoutSets.sessionId,
              sets: sql<number>`sum(case when ${exercises.kind} = 'cardio' then 0 else 1 end)`,
              exercises: sql<number>`count(distinct ${workoutSets.exerciseId})`,
              tonnage: sql<number>`coalesce(sum(coalesce(${workoutSets.reps}, 0) * coalesce(${workoutSets.loadKg}, 0)), 0)`,
              km: sql<number>`coalesce(sum(${workoutSets.distanceKm}), 0)`,
            })
            .from(workoutSets)
            .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
            .where(
              inArray(
                workoutSets.sessionId,
                recent.map((r) => r.id),
              ),
            )
            .groupBy(workoutSets.sessionId)
            .all()
        : []
      ).map((t) => [t.sessionId, t]),
    )
    const recentWithTotals = recent.map((r) => {
      const t = totals.get(r.id)
      return { ...r, sets: t?.sets ?? 0, exercises: t?.exercises ?? 0, tonnage: Math.round(t?.tonnage ?? 0), km: Math.round((t?.km ?? 0) * 10) / 10 }
    })
    const profile = getProfile()
    const kinds = new Map(
      db
        .select({ id: exercises.id, kind: exercises.kind })
        .from(exercises)
        .where(eq(exercises.userId, uid()))
        .all()
        .map((e) => [e.id, e.kind]),
    )
    // Estimated minutes of each version of each day.
    const estimates = Object.fromEntries(
      (program?.days ?? []).map((d) => [
        d.id,
        {
          1: estimateMinutes(d, kinds, 1),
          2: estimateMinutes(d, kinds, 2),
          3: estimateMinutes(d, kinds, 3),
        },
      ]),
    )
    // Effort of the latest finished, rated sessions before today (newest first).
    const rated = db
      .select({ rpe: workoutSessions.rpe })
      .from(workoutSessions)
      .where(and(eq(workoutSessions.userId, uid()), lt(workoutSessions.date, date), isNotNull(workoutSessions.finishedAt), isNotNull(workoutSessions.rpe)))
      .orderBy(desc(workoutSessions.date), desc(workoutSessions.id))
      .limit(3)
      .all()
      .map((s) => s.rpe!)
    // How each program day was done last time (version and place): the card starts from there.
    const lastSetup: Record<number, { date: string; level: number; place: string | null }> = {}
    if (program?.days.length)
      for (const r of db
        .select({ programDayId: workoutSessions.programDayId, date: workoutSessions.date, level: workoutSessions.level, place: workoutSessions.place })
        .from(workoutSessions)
        .where(
          and(
            eq(workoutSessions.userId, uid()),
            inArray(
              workoutSessions.programDayId,
              program.days.map((d) => d.id),
            ),
            lte(workoutSessions.date, date),
            isNotNull(workoutSessions.finishedAt),
          ),
        )
        .orderBy(desc(workoutSessions.date), desc(workoutSessions.id))
        .all())
        lastSetup[r.programDayId!] ??= { date: r.date, level: r.level, place: r.place }
    return c.json({
      program,
      lastSetup,
      fatigue: fatigueAlert(rated),
      suggestedDayId: program ? (suggestedDay(program, date)?.id ?? null) : null,
      sessions,
      week,
      recent: recentWithTotals,
      places: profile?.trainingPlaces ?? [],
      levelMinutes: levelMinutes(profile?.sessionMinutes ?? 60),
      estimates,
    })
  })

  // --- sessions: created at the start, sets logged one by one, finished at the end
  .post(
    '/sessions',
    zValidator(
      'json',
      z.object({
        date: isoDate,
        // Sessions always follow a program day; anything else is logged afterwards (/sessions/log).
        programDayId: z.number().int().positive(),
        level: z.number().int().min(1).max(3).default(2),
        place: z.enum(TRAINING_PLACES).nullish(),
        // Started on the phone with no connection (see workout_sessions.client_id).
        clientId: z.string().min(1).max(64).nullish(),
      }),
    ),
    (c) => {
      const { date, programDayId, level, place, clientId } = c.req.valid('json')
      // Sent again (the answer got lost on a weak connection): the session made the first time.
      const sent = clientId
        ? db
            .select()
            .from(workoutSessions)
            .where(and(eq(workoutSessions.userId, uid()), eq(workoutSessions.clientId, clientId)))
            .get()
        : undefined
      if (sent) return c.json(sent, 200)
      const day = db
        .select()
        .from(programDays)
        .where(and(eq(programDays.userId, uid()), eq(programDays.id, programDayId)))
        .get()
      if (!day) return c.json({ error: 'not_found' }, 404)
      // One session at a time: if today's is still open, "Inizia" reopens it instead of starting another.
      // A preview never started is only a look: it gives way to the one opened now.
      const open = db
        .select()
        .from(workoutSessions)
        .where(and(eq(workoutSessions.userId, uid()), eq(workoutSessions.date, date), isNull(workoutSessions.finishedAt)))
        .get()
      if (open?.startedAt) return c.json(open, 200)
      if (open) db.delete(workoutSessions).where(mineSession(open.id)).run()
      // A program day opens as a preview: its clock starts with "Inizia", which also makes it a
      // training day in the diary.
      const row = db
        .insert(workoutSessions)
        .values({ userId: uid(), date, programDayId: day.id, label: day.name, level, place: place ?? null, clientId: clientId ?? null })
        .returning()
        .get()
      return c.json(row, 201)
    },
  )
  // Log an activity done outside the app (a run tracked by the watch, a bike ride): a session
  // already finished, on any past day, with its cardio set when the activity has one.
  .post(
    '/sessions/log',
    zValidator(
      'json',
      z.object({
        date: isoDate,
        activity: z.enum(ACTIVITY_IDS),
        durationMin: z.number().min(1).max(600),
        distanceKm: z.number().min(0).max(300).nullish(),
        avgHr: z.number().int().min(30).max(240).nullish(),
        rpe: z.number().min(1).max(10).nullish(),
        notes: z.string().trim().max(2000).nullish(),
        // Sent again (a confirm card of the coach chat after a lost answer): the session logged the first time.
        clientId: z.string().min(1).max(64).nullish(),
      }),
    ),
    (c) => {
      const { date, distanceKm, avgHr, clientId, ...input } = c.req.valid('json')
      if (date > serverToday()) return c.json({ error: 'future_date' }, 400)
      const sent = clientId
        ? db
            .select()
            .from(workoutSessions)
            .where(and(eq(workoutSessions.userId, uid()), eq(workoutSessions.clientId, clientId)))
            .get()
        : undefined
      if (sent) return c.json(sent, 201)
      const activity = activityOf(input.activity)!
      const exercise = db
        .select({ id: exercises.id })
        .from(exercises)
        .where(and(eq(exercises.userId, uid()), eq(exercises.name, activity.exercise)))
        .get()
      const row = db.transaction((tx) => {
        const session = tx
          .insert(workoutSessions)
          .values({
            userId: uid(),
            date,
            label: activity.label,
            activity: activity.id,
            durationMin: input.durationMin,
            rpe: input.rpe ?? null,
            notes: input.notes || null,
            clientId: clientId ?? null,
            startedAt: new Date(),
            finishedAt: new Date(),
          })
          .returning()
          .get()
        if (exercise)
          tx.insert(workoutSets)
            .values({
              userId: uid(),
              sessionId: session.id,
              exerciseId: exercise.id,
              durationMin: input.durationMin,
              distanceKm: distanceKm || null,
              avgHr: avgHr ?? null,
              plannedExerciseId: 0,
            })
            .run()
        return session
      })
      const kcalEst = estimateKcal(row.id, row.activity, input.durationMin, input.rpe)
      const saved = db.transaction((tx) => {
        const updated = tx.update(workoutSessions).set({ kcalEst }).where(mineSession(row.id)).returning().get()
        // A logged session makes it a training day and refreshes that day's target.
        touchDay(tx, date, 'allenamento')
        return updated
      })
      return c.json(saved, 201)
    },
  )
  // Do another exercise in place of a planned one (null = back to the plan).
  .put(
    '/sessions/:id/swap',
    zValidator('param', idParam),
    zValidator(
      'json',
      z.object({
        plannedExerciseId: z.number().int().positive(),
        exerciseId: z.number().int().positive().nullable(),
      }),
    ),
    (c) => {
      const { id } = c.req.valid('param')
      const { plannedExerciseId, exerciseId } = c.req.valid('json')
      const session = db.select().from(workoutSessions).where(mineSession(id)).get()
      if (!session) return c.json({ error: 'not_found' }, 404)
      if (exerciseId && missingExercises([exerciseId])) return c.json({ error: 'exercise_not_found' }, 400)
      const swaps = { ...session.swaps }
      if (exerciseId && exerciseId !== plannedExerciseId) swaps[String(plannedExerciseId)] = exerciseId
      else delete swaps[String(plannedExerciseId)]
      // A target the coach set for today was for the exercise it chose: another one goes back to the program's.
      const { [String(plannedExerciseId)]: _, ...targets } = session.targets
      db.update(workoutSessions)
        .set({ swaps, targets, updatedAt: sql`(unixepoch())` })
        .where(mineSession(id))
        .run()
      return c.json({ ok: true }, 200)
    },
  )
  // "Salta esercizio" on a planned exercise (false = "Fallo ora", back to do).
  .put(
    '/sessions/:id/skip',
    zValidator('param', idParam),
    zValidator('json', z.object({ plannedExerciseId: z.number().int().positive(), skipped: z.boolean() })),
    (c) => {
      const { id } = c.req.valid('param')
      const { plannedExerciseId, skipped } = c.req.valid('json')
      const session = db.select().from(workoutSessions).where(mineSession(id)).get()
      if (!session) return c.json({ error: 'not_found' }, 404)
      const others = session.skipped.filter((x) => x !== plannedExerciseId)
      db.update(workoutSessions)
        .set({ skipped: skipped ? [...others, plannedExerciseId] : others, updatedAt: sql`(unixepoch())` })
        .where(mineSession(id))
        .run()
      return c.json({ ok: true }, 200)
    },
  )
  // Warm-up or cool-down done to the end (false = skipped or undone).
  .put(
    '/sessions/:id/routine',
    zValidator('param', idParam),
    zValidator('json', z.object({ part: z.enum(['warmup', 'cooldown']), done: z.boolean() })),
    (c) => {
      const { id } = c.req.valid('param')
      const { part, done } = c.req.valid('json')
      const updated = db
        .update(workoutSessions)
        .set({ [part === 'warmup' ? 'warmupDone' : 'cooldownDone']: done, updatedAt: sql`(unixepoch())` })
        .where(mineSession(id))
        .returning({ id: workoutSessions.id })
        .get()
      return updated ? c.json({ ok: true }, 200) : c.json({ error: 'not_found' }, 404)
    },
  )
  // "Inizia": the session clock starts now (once; starting again keeps the first time).
  .post('/sessions/:id/start', zValidator('param', idParam), zValidator('json', atInput), (c) => {
    const session = startSession(c.req.valid('param').id, c.req.valid('json').at)
    return session ? c.json(session, 200) : c.json({ error: 'not_found' }, 404)
  })
  .get('/sessions/:id', zValidator('param', idParam), (c) => {
    const view = sessionView(c.req.valid('param').id)
    return view ? c.json(view, 200) : c.json({ error: 'not_found' }, 404)
  })
  .post('/sessions/:id/sets', zValidator('param', idParam), zValidator('json', setInput), (c) => {
    const { id } = c.req.valid('param')
    const { at, ...input } = c.req.valid('json')
    if (!db.select({ id: workoutSessions.id }).from(workoutSessions).where(mineSession(id)).get()) return c.json({ error: 'not_found' }, 404)
    if (missingExercises([input.exerciseId])) return c.json({ error: 'exercise_not_found' }, 400)
    // Sent again after a lost answer: the set is already there.
    const sent = input.clientId
      ? db
          .select()
          .from(workoutSets)
          .where(and(eq(workoutSets.userId, uid()), eq(workoutSets.clientId, input.clientId)))
          .get()
      : undefined
    if (sent) return c.json(sent, 200)
    // A set logged without "Inizia" (warm-up skipped): the training has begun.
    startSession(id, at)
    return c.json(
      db
        .insert(workoutSets)
        .values({ ...input, userId: uid(), sessionId: id, createdAt: when(at) })
        .returning()
        .get(),
      201,
    )
  })
  .delete('/sets/:id', zValidator('param', idParam), (c) => {
    const row = db
      .delete(workoutSets)
      .where(and(eq(workoutSets.userId, uid()), eq(workoutSets.id, c.req.valid('param').id)))
      .returning()
      .get()
    return row ? c.json({ ok: true }, 200) : c.json({ error: 'not_found' }, 404)
  })
  // Finish: duration, effort, notes; estimates kcal and refreshes the day's target.
  .post(
    '/sessions/:id/finish',
    zValidator('param', idParam),
    zValidator(
      'json',
      z.object({
        durationMin: z.number().min(1).max(600),
        rpe: z.number().min(1).max(10).nullish(),
        notes: z.string().trim().max(2000).nullish(),
        // When "Termina" was tapped, if the phone sends it later.
        at: z.number().int().positive().nullish(),
      }),
    ),
    (c) => {
      const { id } = c.req.valid('param')
      const { at, ...input } = c.req.valid('json')
      const session = db.select().from(workoutSessions).where(mineSession(id)).get()
      if (!session) return c.json({ error: 'not_found' }, 404)
      const kcalEst = estimateKcal(id, session.activity, input.durationMin, input.rpe)

      const row = db.transaction((tx) => {
        const updated = tx
          .update(workoutSessions)
          .set({
            ...input,
            kcalEst,
            startedAt: session.startedAt ?? when(at),
            // Saving the effort later keeps the time the session ended.
            finishedAt: session.finishedAt ?? when(at),
            updatedAt: sql`(unixepoch())`,
          })
          .where(mineSession(id))
          .returning()
          .get()
        touchDay(tx, session.date, 'allenamento')
        return updated
      })
      return c.json(row, 200)
    },
  )
  .delete('/sessions/:id', zValidator('param', idParam), (c) => {
    const row = db
      .delete(workoutSessions)
      .where(mineSession(c.req.valid('param').id))
      .returning()
      .get()
    if (!row) return c.json({ error: 'not_found' }, 404)
    // Last session of the day gone: back to a normal day.
    const others = db
      .select({ id: workoutSessions.id })
      .from(workoutSessions)
      .where(and(eq(workoutSessions.userId, uid()), eq(workoutSessions.date, row.date)))
      .get()
    db.transaction((tx) => touchDay(tx, row.date, others ? undefined : 'normale'))
    return c.json({ ok: true }, 200)
  })

  // What the phone keeps to run a session with no connection (web/lib/offline.ts): the catalog, the
  // active program, the equipment of each place, the last time of every exercise and the km run in
  // the week before `date`. Enough to open a program day and log it offline.
  .get('/offline/:date', zValidator('param', z.object({ date: isoDate })), (c) => {
    const { date } = c.req.valid('param')
    const programId = activeProgramId()
    return c.json({
      date,
      exercises: db.select().from(exercises).where(eq(exercises.userId, uid())).orderBy(asc(exercises.name)).all(),
      program: programId ? loadProgram(programId) : null,
      equipmentByPlace: getProfile()?.equipmentByPlace ?? {},
      last: lastPerformances(),
      weekKm: kmBetween(addDays(date, -7), addDays(date, -1)),
    })
  })

  // --- progress: volume per muscle, km, records
  // A week or a month of training in plain terms: sessions done (of those planned), time, kcal and km,
  // sets per muscle, and the lifts where the period beat every earlier best. `planned` is for the whole
  // range (the weekly count prorated by its days), `plannedPerWeek` the weekly count itself.
  .get('/stats', zValidator('query', z.object({ from: isoDate, to: isoDate })), (c) => {
    const { from, to } = c.req.valid('query')
    const done = db
      .select({
        id: workoutSessions.id,
        date: workoutSessions.date,
        label: workoutSessions.label,
        activity: workoutSessions.activity,
        durationMin: workoutSessions.durationMin,
        kcalEst: workoutSessions.kcalEst,
        km: sql<number>`coalesce(sum(${workoutSets.distanceKm}), 0)`,
        sets: sql<number>`coalesce(sum(case when ${exercises.kind} = 'cardio' or ${workoutSets.id} is null then 0 else 1 end), 0)`,
      })
      .from(workoutSessions)
      .leftJoin(workoutSets, eq(workoutSets.sessionId, workoutSessions.id))
      .leftJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
      .where(and(eq(workoutSessions.userId, uid()), gte(workoutSessions.date, from), lte(workoutSessions.date, to), isNotNull(workoutSessions.finishedAt)))
      .groupBy(workoutSessions.id)
      .orderBy(asc(workoutSessions.date), asc(workoutSessions.id))
      .all()
      .map((r) => ({ ...r, km: Math.round(r.km * 10) / 10 }))

    const setsPerMuscle: Record<string, number> = {}
    const sets = db
      .select({ muscles: exercises.muscles })
      .from(workoutSets)
      .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
      .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
      .where(and(eq(workoutSets.userId, uid()), gte(workoutSessions.date, from), lte(workoutSessions.date, to), sql`${exercises.kind} != 'cardio'`))
      .all()
    for (const r of sets) for (const m of r.muscles) setsPerMuscle[m] = (setsPerMuscle[m] ?? 0) + 1

    // Records: per loaded lift, the best set of the week (estimated 1RM) when it beats every set before the week.
    const lifts = db
      .select({ exerciseId: workoutSets.exerciseId, name: exercises.name, reps: workoutSets.reps, loadKg: workoutSets.loadKg, date: workoutSessions.date })
      .from(workoutSets)
      .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
      .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
      .where(
        and(
          eq(workoutSets.userId, uid()),
          eq(exercises.kind, 'pesi'),
          lte(workoutSessions.date, to),
          sql`${workoutSets.loadKg} > 0`,
          sql`${workoutSets.reps} > 0`,
        ),
      )
      .all()
    type Lift = { exerciseId: number; name: string; loadKg: number; reps: number; e1rm: number; date: string }
    const before = new Map<number, Lift>()
    const week = new Map<number, Lift>()
    for (const l of lifts) {
      const lift = { exerciseId: l.exerciseId, name: l.name, loadKg: l.loadKg!, reps: l.reps!, e1rm: oneRepMax(l.loadKg!, l.reps!), date: l.date }
      const into = l.date < from ? before : week
      const cur = into.get(l.exerciseId)
      if (!cur || lift.e1rm > cur.e1rm) into.set(l.exerciseId, lift)
    }
    const records = [...week.values()]
      .filter((w) => (before.get(w.exerciseId)?.e1rm ?? 0) < w.e1rm)
      .map((w) => {
        const prev = before.get(w.exerciseId)
        return {
          exerciseId: w.exerciseId,
          name: w.name,
          loadKg: w.loadKg,
          reps: w.reps,
          date: w.date,
          previous: prev ? { loadKg: prev.loadKg, reps: prev.reps } : null,
        }
      })

    const programId = activeProgramId()
    const plannedPerWeek = (programId ? loadProgram(programId)?.days.length : undefined) ?? getProfile()?.trainingDaysPerWeek ?? null
    const planned = plannedPerWeek == null ? null : Math.round((plannedPerWeek * daysIn(from, to)) / 7)
    const sum = (f: (s: (typeof done)[number]) => number | null) => Math.round(done.reduce((n, s) => n + (f(s) ?? 0), 0))
    return c.json({
      sessions: done,
      planned,
      plannedPerWeek,
      minutes: sum((s) => s.durationMin),
      kcal: sum((s) => s.kcalEst),
      km: Math.round(done.reduce((n, s) => n + s.km, 0) * 10) / 10,
      setsPerMuscle,
      records,
    })
  })
