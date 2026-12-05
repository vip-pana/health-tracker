import { sql } from 'drizzle-orm'
import { integer, real, sqliteTable, text, uniqueIndex, index } from 'drizzle-orm/sqlite-core'
import { MEAL_SLOTS, type MealSlot } from '../../shared/nutrition'
import { ACTIVITY_LEVELS, GOALS } from '../../shared/energy'
import { LOCALES } from '../../shared/i18n'
import type { ReminderConfig, ReminderKind } from '../../shared/reminders'
import type { TargetChange } from '../../shared/session-view'
import { FEEDBACK_STATUSES, FEEDBACK_TYPES } from '../../shared/feedback'
import { VIDEO_MOVES, VIDEO_NOTES, VIDEO_VERDICTS, type VideoResult } from '../../shared/video'

const isoDate = (name: string) => text(name).notNull() // YYYY-MM-DD, local to the user

// Whose row it is (see `users`). The default 1 only covers rows written before accounts existed: code always sets it with uid().
const userId = () => integer('user_id').notNull().default(1)
const timestamps = () => ({
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .default(sql`(unixepoch())`),
  updatedAt: integer('updated_at', { mode: 'timestamp' })
    .notNull()
    .default(sql`(unixepoch())`),
})

export const products = sqliteTable(
  'products',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    name: text('name').notNull(),
    brand: text('brand'),
    barcode: text('barcode'),
    source: text('source', { enum: ['openfoodfacts', 'manual'] })
      .notNull()
      .default('manual'),
    baseUnit: text('base_unit', { enum: ['g', 'ml'] })
      .notNull()
      .default('g'),
    // Nutrition values are per 100 base_unit.
    kcal: real('kcal').notNull(),
    protein: real('protein').notNull(),
    carbs: real('carbs').notNull(),
    fat: real('fat').notNull(),
    fiber: real('fiber'),
    sugar: real('sugar'),
    salt: real('salt'),
    pieceLabel: text('piece_label'),
    pieceSize: real('piece_size'),
    packageSize: real('package_size'),
    imageUrl: text('image_url'),
    ...timestamps(),
  },
  (t) => [uniqueIndex('products_user_barcode').on(t.userId, t.barcode), index('products_user_name').on(t.userId, t.name)],
)

export type Product = typeof products.$inferSelect
export type NewProduct = typeof products.$inferInsert

export const plans = sqliteTable('plans', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: userId(),
  name: text('name').notNull(),
  // At most one active plan per user, enforced by the API.
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(false),
  // How many weeks to follow it before changing it (set by the coach, changeable); null = no end.
  weeks: integer('weeks'),
  // Local days (YYYY-MM-DD) it was last made active and stopped being active: its end is activeSince + weeks.
  activeSince: text('active_since'),
  activeUntil: text('active_until'),
  ...timestamps(),
})

// Interchangeable choices for one meal slot, valid on any weekday.
export const mealOptions = sqliteTable(
  'meal_options',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    planId: integer('plan_id')
      .notNull()
      .references(() => plans.id, { onDelete: 'cascade' }),
    mealSlot: text('meal_slot', { enum: MEAL_SLOTS }).notNull(),
    name: text('name').notNull(),
    // How to make it, in a few steps, from the coach: an indication, not a verified recipe.
    prep: text('prep'),
    ...timestamps(),
  },
  (t) => [index('meal_options_plan_slot').on(t.planId, t.mealSlot)],
)

export const mealOptionItems = sqliteTable(
  'meal_option_items',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    mealOptionId: integer('meal_option_id')
      .notNull()
      .references(() => mealOptions.id, { onDelete: 'cascade' }),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    // In the product's base_unit.
    quantity: real('quantity').notNull(),
  },
  (t) => [index('meal_option_items_option').on(t.mealOptionId)],
)

// Weekly suggestion (weekday 1 = Monday): a default, never a constraint.
export const planSchedule = sqliteTable(
  'plan_schedule',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    planId: integer('plan_id')
      .notNull()
      .references(() => plans.id, { onDelete: 'cascade' }),
    weekday: integer('weekday').notNull(),
    mealSlot: text('meal_slot', { enum: MEAL_SLOTS }).notNull(),
    mealOptionId: integer('meal_option_id')
      .notNull()
      .references(() => mealOptions.id, { onDelete: 'cascade' }),
  },
  (t) => [uniqueIndex('plan_schedule_cell').on(t.planId, t.weekday, t.mealSlot)],
)

export type Plan = typeof plans.$inferSelect

// Core table (not nutrition-only): other modules will read it too. One weigh-in per day.
export const bodyWeights = sqliteTable(
  'body_weights',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    date: isoDate('date'),
    weightKg: real('weight_kg').notNull(),
    note: text('note'),
    ...timestamps(),
  },
  (t) => [uniqueIndex('body_weights_user_date').on(t.userId, t.date)],
)

export const diaryDays = sqliteTable(
  'diary_days',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    date: isoDate('date'),
    dayType: text('day_type', { enum: ['normale', 'allenamento'] })
      .notNull()
      .default('normale'),
    // Target of the active plan, refreshed on every change to the day: history keeps it after the plan moves on.
    kcalTarget: real('kcal_target'),
    // Meals deliberately skipped that day ("Salto"): their kcal go to the other meals.
    skippedSlots: text('skipped_slots', { mode: 'json' })
      .$type<MealSlot[]>()
      .notNull()
      .default(sql`'[]'`),
    ...timestamps(),
  },
  (t) => [uniqueIndex('diary_days_user_date').on(t.userId, t.date)],
)

export const diaryEntries = sqliteTable(
  'diary_entries',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    date: isoDate('date'),
    mealSlot: text('meal_slot', { enum: MEAL_SLOTS }).notNull(),
    kind: text('kind', { enum: ['product', 'quick'] }).notNull(),
    productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
    quantity: real('quantity'),
    // Product name (snapshot) or the free text of a quick entry.
    label: text('label').notNull(),
    mealOptionId: integer('meal_option_id').references(() => mealOptions.id, { onDelete: 'set null' }),
    // Snapshot at insert time: fixing a product later does not rewrite history.
    kcal: real('kcal').notNull(),
    protein: real('protein').notNull().default(0),
    carbs: real('carbs').notNull().default(0),
    fat: real('fat').notNull().default(0),
    // Values guessed by the AI from a description ("Descrivi"), not measured.
    estimated: integer('estimated', { mode: 'boolean' }).notNull().default(false),
    ...timestamps(),
  },
  (t) => [index('diary_entries_user_date').on(t.userId, t.date)],
)

export type DiaryEntry = typeof diaryEntries.$inferSelect

export const EXPERIENCE = ['principiante', 'intermedio', 'avanzato'] as const
export const TRAINING_PLACES = ['palestra', 'casa', 'aperto'] as const

// Core table: who the user is and what they want. One row per user; feeds targets and the AI coach.
export const userProfile = sqliteTable('user_profile', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1).unique(),
  birthDate: text('birth_date').notNull(),
  sex: text('sex', { enum: ['m', 'f'] }).notNull(),
  heightCm: real('height_cm').notNull(),
  activityLevel: text('activity_level', { enum: ACTIVITY_LEVELS }).notNull().default('sedentario'),
  goal: text('goal', { enum: GOALS }).notNull().default('mantenere'),
  // Magnitude in kg/week; direction comes from the goal. Null = default pace for the goal.
  rateKgPerWeek: real('rate_kg_per_week'),
  targetWeightKg: real('target_weight_kg'),
  excludedFoods: text('excluded_foods'),
  foodPreferences: text('food_preferences'),
  nutritionNotes: text('nutrition_notes'),
  experience: text('experience', { enum: EXPERIENCE }).notNull().default('principiante'),
  trainingDaysPerWeek: integer('training_days_per_week').notNull().default(3),
  sessionMinutes: integer('session_minutes').notNull().default(60),
  trainingPlaces: text('training_places', { mode: 'json' }).$type<(typeof TRAINING_PLACES)[number][]>().notNull().default([]),
  // What is available where the user trains. A gym has everything, so only home and outdoors are listed.
  equipmentByPlace: text('equipment_by_place', { mode: 'json' }).$type<Partial<Record<'casa' | 'aperto', string[]>>>().notNull().default({}),
  injuries: text('injuries'),
  trainingNotes: text('training_notes'),
  // Correction to the computed daily kcal set by an approved coach review (0 = none), and why.
  kcalAdjustment: real('kcal_adjustment').notNull().default(0),
  kcalAdjustmentNote: text('kcal_adjustment_note'),
  ...timestamps(),
})

export type UserProfile = typeof userProfile.$inferSelect

export const EXERCISE_KINDS = ['pesi', 'corpo_libero', 'cardio'] as const

export const exercises = sqliteTable(
  'exercises',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    name: text('name').notNull(),
    // Other names for the same movement (English, gym slang, a trainer's wording): shared/exercise-names.ts.
    aliases: text('aliases', { mode: 'json' }).$type<string[]>().notNull().default([]),
    kind: text('kind', { enum: EXERCISE_KINDS }).notNull(),
    // Multi-joint lifts progress by +5% instead of a flat +2.5 kg.
    compound: integer('compound', { mode: 'boolean' }).notNull().default(false),
    // Held positions (plank, wall sit): reps targets and logged reps are SECONDS held.
    timed: integer('timed', { mode: 'boolean' }).notNull().default(false),
    // Done on each side (side plank, lunges): reps and seconds are the total, half per side.
    sided: integer('sided', { mode: 'boolean' }).notNull().default(false),
    // Photos of the movement: public/exercises/<media>/0.jpg (start) and 1.jpg (end). Null = none.
    media: text('media'),
    // Movement pattern (squat, hinge, spinta_orizzontale, corsa…): exercises sharing it are alternatives.
    pattern: text('pattern'),
    muscles: text('muscles', { mode: 'json' }).$type<string[]>().notNull().default([]),
    // Equipment needed (names match the profile's equipment list); empty = none.
    equipment: text('equipment', { mode: 'json' }).$type<string[]>().notNull().default([]),
    // Incline bench exercises: the back rest angle in degrees (the user sets it to their bench).
    // Null = not an incline bench exercise.
    benchAngle: integer('bench_angle'),
    notes: text('notes'),
    ...timestamps(),
  },
  (t) => [uniqueIndex('exercises_user_name').on(t.userId, t.name)],
)

export const trainingPrograms = sqliteTable('training_programs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: userId(),
  name: text('name').notNull(),
  goal: text('goal'),
  weeks: integer('weeks'),
  notes: text('notes'),
  // pt: imported from the trainer's PDF.
  source: text('source', { enum: ['manuale', 'ai', 'pt'] })
    .notNull()
    .default('manuale'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(false),
  // Local days (YYYY-MM-DD) it was last made active and stopped being active: its end is activeSince + weeks.
  activeSince: text('active_since'),
  activeUntil: text('active_until'),
  ...timestamps(),
})

export const programDays = sqliteTable(
  'program_days',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    programId: integer('program_id')
      .notNull()
      .references(() => trainingPrograms.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    // Suggested weekday (1 = Monday), not binding.
    weekday: integer('weekday'),
    position: integer('position').notNull().default(0),
  },
  (t) => [index('program_days_program').on(t.programId)],
)

export const programExercises = sqliteTable(
  'program_exercises',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    dayId: integer('day_id')
      .notNull()
      .references(() => programDays.id, { onDelete: 'cascade' }),
    exerciseId: integer('exercise_id')
      .notNull()
      .references(() => exercises.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
    // Session lengths (1 corto, 2 medio, 3 lungo) this row belongs to: a day comes in three versions.
    minLevel: integer('min_level').notNull().default(1),
    maxLevel: integer('max_level').notNull().default(3),
    // Strength / bodyweight.
    sets: integer('sets'),
    repsMin: integer('reps_min'),
    repsMax: integer('reps_max'),
    // Reps that change set by set (a pyramid, "12-10-8"): one number per set. When set, `sets` is its length
    // and repsMin/repsMax its lowest and highest (shared/training.ts setReps()). Null = the same range every set.
    repsBySet: text('reps_by_set', { mode: 'json' }).$type<number[]>(),
    // Ramp-up sets before the work sets ("con 2 serie di avvicinamento"): suggested, not logged.
    warmupSets: integer('warmup_sets'),
    // Done in a superset with the next row of the day ("A + B", "in superserie con"): the two (or more, chained)
    // alternate set by set, resting only after the round. The last row of a chain has it false.
    supersetWithNext: integer('superset_with_next', { mode: 'boolean' }).notNull().default(false),
    targetLoadKg: real('target_load_kg'),
    targetRpe: real('target_rpe'),
    restSec: integer('rest_sec'),
    // Cardio.
    durationMin: real('duration_min'),
    distanceKm: real('distance_km'),
    targetPace: text('target_pace'),
    hrZone: integer('hr_zone'),
    cardioType: text('cardio_type'),
    notes: text('notes'),
  },
  (t) => [index('program_exercises_day').on(t.dayId)],
)

export const workoutSessions = sqliteTable(
  'workout_sessions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    date: isoDate('date'),
    programDayId: integer('program_day_id').references(() => programDays.id, { onDelete: 'set null' }),
    // Day name snapshot: the program can change later.
    label: text('label').notNull(),
    // Logged activity (and the free sessions of before 2026-11-29): what it is (corsa, bici… see shared ACTIVITIES); null for a program day.
    activity: text('activity'),
    level: integer('level').notNull().default(2),
    place: text('place', { enum: TRAINING_PLACES }),
    // Planned exercise id → exercise done instead (missing equipment, or the user's choice).
    swaps: text('swaps', { mode: 'json' }).$type<Record<string, number>>().notNull().default({}),
    // Planned exercise id → today's target in place of the program's (sets, reps…: the session coach's "Applica").
    targets: text('targets', { mode: 'json' }).$type<Record<string, TargetChange>>().notNull().default({}),
    // Planned exercise ids the user skipped ("Salta esercizio"); a slot with sets logged counts as done anyway.
    skipped: text('skipped', { mode: 'json' }).$type<number[]>().notNull().default([]),
    durationMin: real('duration_min'),
    rpe: real('rpe'),
    notes: text('notes'),
    // Warm-up and cool-down (worked out by the app, shared/routines.ts): done to the end or not.
    warmupDone: integer('warmup_done', { mode: 'boolean' }).notNull().default(false),
    cooldownDone: integer('cooldown_done', { mode: 'boolean' }).notNull().default(false),
    // Estimated kcal above resting, set when the session is finished.
    kcalEst: real('kcal_est'),
    // When the training began: a program day opens as a preview and starts with "Inizia" (or the
    // first logged set); logged activities are created finished. Null = not started yet.
    startedAt: integer('started_at', { mode: 'timestamp' }),
    finishedAt: integer('finished_at', { mode: 'timestamp' }),
    // Made by the phone with no connection and sent later (web/lib/offline.ts): sending it again
    // returns the same row instead of a second one.
    clientId: text('client_id'),
    ...timestamps(),
  },
  (t) => [index('workout_sessions_user_date').on(t.userId, t.date), uniqueIndex('workout_sessions_user_client').on(t.userId, t.clientId)],
)

export const workoutSets = sqliteTable(
  'workout_sets',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    sessionId: integer('session_id')
      .notNull()
      .references(() => workoutSessions.id, { onDelete: 'cascade' }),
    exerciseId: integer('exercise_id')
      .notNull()
      .references(() => exercises.id, { onDelete: 'cascade' }),
    reps: integer('reps'),
    loadKg: real('load_kg'),
    durationMin: real('duration_min'),
    distanceKm: real('distance_km'),
    avgHr: integer('avg_hr'),
    // The planned exercise (program slot) this set counts for, also when another exercise was done
    // in its place; 0 for exercises added off-plan; null for sets logged before 2026-11-02 (matched
    // by exercise). Keeps an exercise done twice in one session (off-plan and as a swap) as two cards.
    plannedExerciseId: integer('planned_exercise_id'),
    // Logged with no connection and sent later: see workout_sessions.client_id.
    clientId: text('client_id'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index('workout_sets_session').on(t.sessionId),
    index('workout_sets_exercise').on(t.exerciseId),
    uniqueIndex('workout_sets_user_client').on(t.userId, t.clientId),
  ],
)

export type Exercise = typeof exercises.$inferSelect
export type WorkoutSet = typeof workoutSets.$inferSelect

// Every request to the AI coach and what came back. Drafts become real only when approved.
export const aiProposals = sqliteTable(
  'ai_proposals',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    kind: text('kind', { enum: ['piano_alimentare', 'scheda'] }).notNull(),
    // importazione: a program written by the person's trainer, read from a PDF (coach/import.ts).
    origin: text('origin', { enum: ['generazione', 'revisione', 'chat', 'importazione'] })
      .notNull()
      .default('generazione'),
    status: text('status', { enum: ['in_corso', 'bozza', 'errore', 'approvata', 'scartata'] })
      .notNull()
      .default('in_corso'),
    model: text('model').notNull(),
    // What the user asked for in their own words (optional).
    request: text('request'),
    // Exactly what was sent to the provider, for the record.
    sent: text('sent', { mode: 'json' }).$type<unknown>(),
    reply: text('reply'),
    draft: text('draft', { mode: 'json' }).$type<unknown>(),
    explanation: text('explanation'),
    warnings: text('warnings', { mode: 'json' }).$type<string[]>().notNull().default([]),
    error: text('error'),
    attempts: integer('attempts').notNull().default(0),
    // Plan or program created on approval (or the one updated, see targetId).
    appliedId: integer('applied_id'),
    // The program this draft edits (asked from its "Chiedi al coach"): approving updates it in place
    // instead of creating a new one. Null for a new program, a meal plan or a review.
    targetId: integer('target_id').references(() => trainingPrograms.id, { onDelete: 'set null' }),
    ...timestamps(),
  },
  (t) => [index('ai_proposals_user_created').on(t.userId, t.createdAt)],
)

export type AiProposal = typeof aiProposals.$inferSelect
export type AiCall = typeof aiCalls.$inferSelect

// The coach's main conversations: the chat bubble always starts a new one, the old ones stay to reopen.
// Its title is the first thing asked, until the user renames it (`title`).
export const coachChats = sqliteTable(
  'coach_chats',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    title: text('title'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index('coach_chats_user').on(t.userId)],
)

export const coachMessages = sqliteTable(
  'coach_messages',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    role: text('role', { enum: ['user', 'assistant'] }).notNull(),
    // text = a normal message; action = a quick action the user tapped (review, new plan/program);
    // proposal = card tracking a draft (see proposalId); review = card with the computed review facts (data);
    // suggestion = a change the coach offered in the chat ({ kind, request } in data), waiting for the user's ok:
    // accepting it starts the draft and turns the row into a proposal card.
    // swaps = exercises the coach offered to change for one workout session only ({ swaps: [{ slot, to }], applied } in data).
    // meal = a meal the user told the chat about, estimated dish by dish (ChatMeal in coach/chat.ts): logged
    // only when the user taps "Aggiungi" on the card.
    // confirm = something else the coach offered to do from the chat (ChatConfirm in coach/actions.ts: a note for
    // the profile, a weigh-in, an activity, a report to the team): done only when the user confirms the card.
    kind: text('kind', { enum: ['text', 'action', 'proposal', 'review', 'suggestion', 'swaps', 'meal', 'confirm'] })
      .notNull()
      .default('text'),
    // Readable text for every kind: it is also what the model sees in the conversation history.
    content: text('content').notNull(),
    data: text('data', { mode: 'json' }).$type<unknown>(),
    // Set when the message is about a draft (plan or program change) to approve.
    proposalId: integer('proposal_id').references(() => aiProposals.id, { onDelete: 'set null' }),
    // The conversation of the main chat it belongs to (null for a workout's talk).
    chatId: integer('chat_id').references(() => coachChats.id, { onDelete: 'cascade' }),
    // Set for the talk during a workout (asked from the session screen): its own thread, not in the main chat.
    sessionId: integer('session_id').references(() => workoutSessions.id, { onDelete: 'cascade' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index('coach_messages_user').on(t.userId, t.id), index('coach_messages_chat').on(t.chatId)],
)

// Body measurements, at most one set per day (a second entry overwrites). All optional: log what you measure.
export const bodyMeasurements = sqliteTable(
  'body_measurements',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    date: isoDate('date'),
    waistCm: real('waist_cm'),
    hipsCm: real('hips_cm'),
    chestCm: real('chest_cm'),
    armCm: real('arm_cm'),
    thighCm: real('thigh_cm'),
    bodyFatPct: real('body_fat_pct'),
    note: text('note'),
    ...timestamps(),
  },
  (t) => [uniqueIndex('body_measurements_user_date').on(t.userId, t.date)],
)

export type BodyMeasurement = typeof bodyMeasurements.$inferSelect

// One row per short paid AI call (a chat message, a meal estimate), for the daily caps. Never deleted
// by the user: clearing the chat must not reset the count.
export const aiCalls = sqliteTable(
  'ai_calls',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    // lettura_scheda: photos of a trainer's program read into text (coach/read.ts).
    kind: text('kind', { enum: ['stima_pasto', 'chat', 'lettura_scheda'] }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index('ai_calls_user_created').on(t.userId, t.createdAt)],
)

// Devices that accept Web Push (the PWA on the phone), for the rest-timer notification and the reminders.
export const pushSubscriptions = sqliteTable(
  'push_subscriptions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [uniqueIndex('push_subscriptions_endpoint').on(t.endpoint)],
)

// Daily reminders (server/reminders.ts): one row per user, created the first time they are saved.
// Things to buy that are not in the plan (detergent, coffee, a friend's dinner): added by hand to the
// shopping list, so it covers the whole shop. Ticked ones go away when the list is cleared.
export const shoppingItems = sqliteTable(
  'shopping_items',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    name: text('name').notNull(),
    done: integer('done', { mode: 'boolean' }).notNull().default(false),
    ...timestamps(),
  },
  (t) => [index('shopping_items_user').on(t.userId)],
)

export const reminderSettings = sqliteTable('reminder_settings', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1).unique(),
  config: text('config', { mode: 'json' }).$type<Partial<ReminderConfig>>().notNull(),
  // Language of the texts: reminders leave outside any request, so the last one the app sent is kept.
  locale: text('locale', { enum: LOCALES }).notNull().default('it'),
  // Day (YYYY-MM-DD) each reminder was last checked at its time: at most one per day, sent or not.
  sent: text('sent', { mode: 'json' })
    .$type<Partial<Record<ReminderKind, string>>>()
    .notNull()
    .default(sql`'{}'`),
  ...timestamps(),
})

// --- Accounts (from 2026-11-03): one person per row, signing up only with an invite.
// User 1 is the original owner: the first account created ("setup") takes id 1 and keeps all existing data.
export const users = sqliteTable(
  'users',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    // Lowercased and trimmed before saving: the login is case-insensitive.
    email: text('email').notNull(),
    // Not used any more (sign-in is by email code or Google since 2026-11-04); always '!' and kept only
    // so the column does not need a table rebuild.
    passwordHash: text('password_hash').notNull(),
    // Can create invites.
    isAdmin: integer('is_admin', { mode: 'boolean' }).notNull().default(false),
    // GDPR: explicit consent to processing health data (art. 9.2.a) and the 18+ statement, with the
    // version of the privacy notice it was given for (PRIVACY_VERSION). Null = not given yet: the app
    // asks before anything else.
    consentAt: integer('consent_at', { mode: 'timestamp' }),
    consentVersion: text('consent_version'),
    // The user proved the address is theirs (an email code or Google): always, since accounts are made that way.
    emailVerifiedAt: integer('email_verified_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [uniqueIndex('users_email').on(t.email)],
)

// A signed-in device. The app keeps the random token and sends it as "Authorization: Bearer";
// only its SHA-256 is stored, so a copy of the database does not let anyone in.
export const sessions = sqliteTable(
  'sessions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .default(sql`(unixepoch())`),
    lastUsedAt: integer('last_used_at', { mode: 'timestamp' })
      .notNull()
      .default(sql`(unixepoch())`),
    expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
    // What signed in, read from the User-Agent ("iPhone · App", "Mac · Safari"; auth/device.ts): only this
    // label is kept, never the raw header. Null when it could not be told.
    device: text('device'),
  },
  (t) => [uniqueIndex('sessions_token').on(t.tokenHash), index('sessions_user').on(t.userId)],
)

// One-time sign-up links an admin hands out. Like sessions, only the code's hash is stored.
export const invites = sqliteTable(
  'invites',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    // Who created it.
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull(),
    // Who signed up with it (null while unused).
    usedBy: integer('used_by').references(() => users.id, { onDelete: 'set null' }),
    usedAt: integer('used_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .default(sql`(unixepoch())`),
    expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  },
  (t) => [uniqueIndex('invites_code').on(t.codeHash)],
)

// Sign-in accounts from outside (Google today, Apple later) linked to a user: the provider's stable id
// (`sub`), never the email, which can change. A user can have a password, identities, or both.
export const userIdentities = sqliteTable(
  'user_identities',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider', { enum: ['google'] }).notNull(),
    subject: text('subject').notNull(),
    // The provider's email when linked, shown in Impostazioni.
    email: text('email'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [uniqueIndex('user_identities_subject').on(t.provider, t.subject), index('user_identities_user').on(t.userId)],
)

// Sign-in by email: one message carries a 6-digit code (typed in the app, which on an iPhone Home screen
// cannot receive the link) and a link (one tap from a computer). Both end in the same row. Only SHA-256
// hashes are stored; 10 minutes, one use, 5 wrong codes and it is gone.
// - login: an existing account signs in;
// - signup: an invite in progress; the account is created only when the code is confirmed (so a mistyped
//   email does not burn the invite), hence no user yet: email and invite are kept here;
// - delete: confirms deleting the account.
export const emailTokens = sqliteTable(
  'email_tokens',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['login', 'signup', 'delete', 'email_change'] }).notNull(),
    email: text('email').notNull(),
    inviteId: integer('invite_id').references(() => invites.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
    usedAt: integer('used_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [uniqueIndex('email_tokens_hash').on(t.tokenHash), index('email_tokens_email').on(t.email, t.kind)],
)

// What the users tell the team (shared/feedback.ts): a problem, an idea, something they do not like. Sent from the
// coach chat (a card they confirm) or from Impostazioni; the admins read and triage them (status). `page`, `device`
// and `version` say where it came from, so nobody has to ask. `digestedAt`: already in a weekly email to the admins.
export const feedback = sqliteTable(
  'feedback',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    type: text('type', { enum: FEEDBACK_TYPES }).notNull(),
    text: text('text').notNull(),
    source: text('source', { enum: ['chat', 'impostazioni'] }).notNull(),
    page: text('page'),
    device: text('device'),
    version: text('version'),
    status: text('status', { enum: FEEDBACK_STATUSES }).notNull().default('nuova'),
    digestedAt: integer('digested_at', { mode: 'timestamp' }),
    ...timestamps(),
  },
  (t) => [index('feedback_user').on(t.userId), index('feedback_status').on(t.status)],
)

// Video analysis of a set (SPEC "Analisi video della serie"): the phone uploads the video after the set,
// a GPU worker (worker/pose/) claims it, finds the reps and sends back what it saw (shared/video.ts).
// The video file lives on disk (server/video.ts), deleted once analysed unless VIDEO_KEEP=1.
export const videoAnalyses = sqliteTable(
  'video_analyses',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    sessionId: integer('session_id').references(() => workoutSessions.id, { onDelete: 'set null' }),
    exerciseId: integer('exercise_id').references(() => exercises.id, { onDelete: 'set null' }),
    // The movement the worker analyses (VIDEO_MOVES), fixed at upload.
    move: text('move', { enum: VIDEO_MOVES }).notNull(),
    // in_coda → in_corso → pronta | errore
    status: text('status', { enum: ['in_coda', 'in_corso', 'pronta', 'errore'] })
      .notNull()
      .default('in_coda'),
    // File name inside the video folder; null once deleted.
    file: text('file'),
    mime: text('mime').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    result: text('result', { mode: 'json' }).$type<VideoResult>(),
    error: text('error'),
    // Which worker took it and when: a job claimed long ago with no answer goes back in the queue.
    worker: text('worker'),
    claimedAt: integer('claimed_at', { mode: 'timestamp' }),
    finishedAt: integer('finished_at', { mode: 'timestamp' }),
    ...timestamps(),
  },
  (t) => [index('video_analyses_user').on(t.userId, t.createdAt), index('video_analyses_status').on(t.status, t.createdAt)],
)

// The user's answer to each observation of an analysis ("giusta" / "sbagliata"): never edited, a new
// answer is a new row, so the history stays for comparing users, experts and model versions.
export const videoFeedback = sqliteTable(
  'video_feedback',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: userId(),
    analysisId: integer('analysis_id')
      .notNull()
      .references(() => videoAnalyses.id, { onDelete: 'cascade' }),
    // 1-based rep and the observation it answers (a VideoNote); rep 0 with no note = the rep count itself.
    rep: integer('rep').notNull(),
    note: text('note', { enum: VIDEO_NOTES }),
    verdict: text('verdict', { enum: VIDEO_VERDICTS }).notNull(),
    comment: text('comment'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index('video_feedback_analysis').on(t.analysisId)],
)
