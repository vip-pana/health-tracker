/*
  Development only: fill a local account with believable fake data, to try the app on something real.

    bun scripts/seed-dev.ts            # into user 1
    bun scripts/seed-dev.ts --user 2

  Replaces the account's data (the account itself and its exercise catalog stay): profile, 8 weeks of
  weight and measurements, an active meal plan with its week, 14 days of diary, an active 3-day program
  and its sessions of the last 4 weeks. Dates are relative to today, so it always looks current.
*/
import { and, eq, getTableName, inArray, is } from 'drizzle-orm'
import { SQLiteTable, type SQLiteColumn } from 'drizzle-orm/sqlite-core'

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run with NODE_ENV=production: this script replaces an account’s data.')
  process.exit(1)
}
const args = process.argv.slice(2)
const userId = args[0] === '--user' ? Number(args[1]) : 1

const { db, sqlite } = await import('../src/server/db/client')
const s = await import('../src/server/db/schema')

if (!db.select().from(s.users).where(eq(s.users.id, userId)).get()) {
  console.error(`No local account with id ${userId}: create it from /accedi first.`)
  process.exit(1)
}

// Small deterministic random (same data on every run).
let seed = 42
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)]!
const round1 = (n: number) => Math.round(n * 10) / 10

// Local dates (YYYY-MM-DD), like the server's "today".
const day = (offset: number) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const weekdayOf = (offset: number) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return ((d.getDay() + 6) % 7) + 1 // 1 = Monday
}

// Wipe the account's data, keeping the user row, its sessions and its exercise catalog.
const KEEP = new Set(['users', 'sessions', 'invites', 'email_tokens', 'user_identities', 'push_subscriptions', 'exercises'])
type UserTable = SQLiteTable & { userId: SQLiteColumn }
const userTables = (Object.values(s) as unknown[]).filter((t): t is UserTable => is(t, SQLiteTable) && 'userId' in t && !KEEP.has(getTableName(t)))

db.transaction((tx) => {
  sqlite.run('PRAGMA defer_foreign_keys = ON')
  for (const t of userTables) tx.delete(t).where(eq(t.userId, userId)).run()

  // --- Profile: 35, male, recomposition towards 75 kg.
  tx.insert(s.userProfile)
    .values({
      userId,
      birthDate: '1990-05-12',
      sex: 'm',
      heightCm: 178,
      activityLevel: 'moderato',
      goal: 'ricomposizione',
      rateKgPerWeek: 0.3,
      targetWeightKg: 75,
      excludedFoods: 'funghi',
      foodPreferences: 'cucina mediterranea, poco tempo a pranzo',
      experience: 'intermedio',
      trainingDaysPerWeek: 3,
      sessionMinutes: 60,
      trainingPlaces: ['palestra', 'casa'],
      equipmentByPlace: { casa: ['manubri', 'elastici', 'tappetino'] },
    })
    .run()

  // --- Weight: 8 weeks from ~79.5 to ~76.3 kg, with daily noise (and a few missed days).
  for (let i = 55; i >= 0; i--) {
    if (rnd() < 0.15) continue
    const trend = 76.3 + (i / 55) * 3.2
    tx.insert(s.bodyWeights)
      .values({ userId, date: day(-i), weightKg: round1(trend + (rnd() - 0.5) * 0.8) })
      .run()
  }
  // --- Measurements: every week.
  for (let w = 7; w >= 0; w--)
    tx.insert(s.bodyMeasurements)
      .values({
        userId,
        date: day(-w * 7),
        waistCm: round1(84 + w * 0.6 + (rnd() - 0.5)),
        hipsCm: round1(98 + w * 0.2),
        chestCm: round1(101 - w * 0.1),
        armCm: round1(34.5 - w * 0.05),
        thighCm: 57,
      })
      .run()

  // --- Products (per 100 g/ml) and the meal plan.
  const P = Object.fromEntries(
    (
      [
        ['Fiocchi d’avena', 372, 13, 59, 7],
        ['Yogurt greco 0%', 57, 10, 4, 0.2],
        ['Banana', 89, 1.1, 23, 0.3],
        ['Pane integrale', 247, 9, 41, 3.4],
        ['Uova', 143, 13, 0.7, 9.5],
        ['Pasta di semola', 353, 13, 71, 1.5],
        ['Riso basmati', 350, 8, 78, 0.6],
        ['Petto di pollo', 110, 23, 0, 1.5],
        ['Salmone', 208, 20, 0, 13],
        ['Ceci lessati', 120, 7, 17, 2.4],
        ['Zucchine', 17, 1.2, 3.1, 0.3],
        ['Insalata mista', 18, 1.3, 2.9, 0.2],
        ['Olio extravergine', 884, 0, 0, 100],
        ['Mandorle', 579, 21, 22, 50],
        ['Mela', 52, 0.3, 14, 0.2],
        ['Parmigiano', 392, 33, 0, 28],
      ] as const
    ).map(([name, kcal, protein, carbs, fat]) => [
      name,
      tx.insert(s.products).values({ userId, name, source: 'manual', baseUnit: 'g', kcal, protein, carbs, fat }).returning().get(),
    ]),
  )
  const plan = tx.insert(s.plans).values({ userId, name: 'Ricomposizione — autunno', isActive: true }).returning().get()
  type Slot = 'colazione' | 'spuntino' | 'pranzo' | 'merenda' | 'cena'
  const options: Record<Slot, { id: number; items: [string, number][] }[]> = { colazione: [], spuntino: [], pranzo: [], merenda: [], cena: [] }
  const addOption = (slot: Slot, name: string, items: [string, number][]) => {
    const o = tx.insert(s.mealOptions).values({ userId, planId: plan.id, mealSlot: slot, name }).returning().get()
    for (const [p, quantity] of items) tx.insert(s.mealOptionItems).values({ userId, mealOptionId: o.id, productId: P[p]!.id, quantity }).run()
    options[slot].push({ id: o.id, items })
  }
  addOption('colazione', 'Porridge con banana', [
    ['Fiocchi d’avena', 60],
    ['Yogurt greco 0%', 150],
    ['Banana', 100],
  ])
  addOption('colazione', 'Toast e uova', [
    ['Pane integrale', 80],
    ['Uova', 120],
  ])
  addOption('spuntino', 'Mela e mandorle', [
    ['Mela', 150],
    ['Mandorle', 20],
  ])
  addOption('pranzo', 'Pasta, ceci e zucchine', [
    ['Pasta di semola', 90],
    ['Ceci lessati', 120],
    ['Zucchine', 150],
    ['Olio extravergine', 10],
  ])
  addOption('pranzo', 'Riso e pollo', [
    ['Riso basmati', 90],
    ['Petto di pollo', 150],
    ['Zucchine', 150],
    ['Olio extravergine', 10],
  ])
  addOption('merenda', 'Yogurt greco', [['Yogurt greco 0%', 170]])
  addOption('cena', 'Salmone e insalata', [
    ['Salmone', 150],
    ['Insalata mista', 120],
    ['Pane integrale', 60],
    ['Olio extravergine', 10],
  ])
  addOption('cena', 'Pollo, insalata e parmigiano', [
    ['Petto di pollo', 180],
    ['Insalata mista', 120],
    ['Parmigiano', 20],
    ['Pane integrale', 60],
    ['Olio extravergine', 10],
  ])
  for (let wd = 1; wd <= 7; wd++)
    for (const slot of Object.keys(options) as Slot[]) {
      const list = options[slot]
      tx.insert(s.planSchedule)
        .values({ userId, planId: plan.id, weekday: wd, mealSlot: slot, mealOptionId: list[(wd - 1) % list.length]!.id })
        .run()
    }

  // --- Diary: the last 14 days, mostly from the plan; a skipped snack now and then, a pizza on Saturdays.
  for (let i = 13; i >= 0; i--) {
    const date = day(-i)
    const wd = weekdayOf(-i)
    const skipped: Slot[] = rnd() < 0.25 ? ['merenda'] : []
    const training = wd === 1 || wd === 3 || wd === 5
    tx.insert(s.diaryDays)
      .values({ userId, date, dayType: training ? 'allenamento' : 'normale', skippedSlots: skipped })
      .run()
    for (const slot of Object.keys(options) as Slot[]) {
      if (skipped.includes(slot) || (i === 0 && (slot === 'merenda' || slot === 'cena'))) continue
      if (wd === 6 && slot === 'cena') {
        tx.insert(s.diaryEntries)
          .values({ userId, date, mealSlot: slot, kind: 'quick', label: 'Pizza margherita', kcal: 850, protein: 32, carbs: 105, fat: 30, estimated: true })
          .run()
        continue
      }
      const option = pick(options[slot])
      for (const [p, qty] of option.items) {
        const prod = P[p]!
        const quantity = Math.round((qty * (0.9 + rnd() * 0.2)) / 5) * 5
        const f = quantity / 100
        tx.insert(s.diaryEntries)
          .values({
            userId,
            date,
            mealSlot: slot,
            kind: 'product',
            productId: prod.id,
            quantity,
            label: prod.name,
            mealOptionId: option.id,
            kcal: Math.round(prod.kcal * f),
            protein: round1(prod.protein * f),
            carbs: round1(prod.carbs * f),
            fat: round1(prod.fat * f),
          })
          .run()
      }
    }
  }

  // --- Training: an active 3-day program (Mon/Wed/Fri) and the sessions of the last 4 weeks.
  const ex = Object.fromEntries(
    tx
      .select()
      .from(s.exercises)
      .where(
        and(
          eq(s.exercises.userId, userId),
          inArray(s.exercises.name, [
            'Squat con bilanciere',
            'Panca piana con bilanciere',
            'Rematore con bilanciere',
            'Stacco rumeno',
            'Military press',
            'Lat machine',
            'Leg press',
            'Plank',
            'Hip thrust',
            'Curl con manubri',
          ]),
        ),
      )
      .all()
      .map((e) => [e.name, e]),
  )
  const program = tx
    .insert(s.trainingPrograms)
    .values({ userId, name: 'Forza 3 giorni', goal: 'Ricomposizione', weeks: 8, source: 'manuale', isActive: true })
    .returning()
    .get()
  const days: { weekday: number; name: string; list: [string, number, number, number, number][] }[] = [
    {
      weekday: 1,
      name: 'A — Spinta e gambe',
      list: [
        ['Squat con bilanciere', 4, 6, 8, 70],
        ['Panca piana con bilanciere', 4, 6, 8, 60],
        ['Military press', 3, 8, 10, 35],
        ['Plank', 3, 0, 0, 0],
      ],
    },
    {
      weekday: 3,
      name: 'B — Tirata',
      list: [
        ['Stacco rumeno', 4, 8, 10, 70],
        ['Rematore con bilanciere', 4, 8, 10, 55],
        ['Lat machine', 3, 10, 12, 50],
        ['Curl con manubri', 3, 10, 12, 12],
      ],
    },
    {
      weekday: 5,
      name: 'C — Gambe e glutei',
      list: [
        ['Leg press', 4, 10, 12, 140],
        ['Hip thrust', 3, 8, 10, 80],
        ['Panca piana con bilanciere', 3, 8, 10, 55],
        ['Plank', 3, 0, 0, 0],
      ],
    },
  ]
  for (const [position, d] of days.entries()) {
    const pd = tx.insert(s.programDays).values({ userId, programId: program.id, name: d.name, weekday: d.weekday, position }).returning().get()
    const planned = d.list.map(([name, sets, repsMin, repsMax, load], i) =>
      tx
        .insert(s.programExercises)
        .values({
          userId,
          dayId: pd.id,
          exerciseId: ex[name]!.id,
          position: i,
          sets,
          ...(repsMin ? { repsMin, repsMax, targetLoadKg: load } : { durationMin: 1 }),
          restSec: repsMin ? 120 : 60,
        })
        .returning()
        .get(),
    )
    for (let i = 27; i >= 1; i--) {
      if (weekdayOf(-i) !== d.weekday || rnd() < 0.15) continue
      const progress = (27 - i) / 27
      const session = tx
        .insert(s.workoutSessions)
        .values({
          userId,
          date: day(-i),
          programDayId: pd.id,
          label: d.name,
          level: 2,
          place: 'palestra',
          durationMin: 55 + Math.round(rnd() * 15),
          rpe: 6 + Math.round(rnd() * 3),
          warmupDone: true,
          cooldownDone: rnd() < 0.7,
          kcalEst: 320 + Math.round(rnd() * 80),
          finishedAt: new Date(`${day(-i)}T19:30:00`),
        })
        .returning()
        .get()
      for (const pe of planned)
        for (let set = 0; set < (pe.sets ?? 3); set++)
          tx.insert(s.workoutSets)
            .values({
              userId,
              sessionId: session.id,
              exerciseId: pe.exerciseId,
              plannedExerciseId: pe.id,
              ...(pe.repsMin
                ? {
                    reps: pe.repsMin + Math.round(rnd() * ((pe.repsMax ?? pe.repsMin) - pe.repsMin)),
                    loadKg: round1((pe.targetLoadKg ?? 0) * (0.92 + progress * 0.1)),
                  }
                : { durationMin: 0.75 + rnd() * 0.5 }),
            })
            .run()
    }
  }
})

const count = (t: UserTable) => db.select().from(t).where(eq(t.userId, userId)).all().length
console.log(`Fake data for user ${userId}:`)
for (const t of [s.bodyWeights, s.bodyMeasurements, s.products, s.mealOptions, s.diaryEntries, s.workoutSessions, s.workoutSets] as UserTable[])
  console.log(`  ${getTableName(t).padEnd(18)} ${count(t)}`)
const broken = sqlite.query('PRAGMA foreign_key_check').all()
console.log(broken.length ? `Foreign keys: ${broken.length} broken references!` : 'Foreign keys: all fine.')
