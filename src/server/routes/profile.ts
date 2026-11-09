import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { EXPERIENCE, TRAINING_PLACES, userProfile } from '../db/schema'
import { ACTIVITY_LEVELS, GOALS, PROFILE_RANGES, plausibleBirthDate, type RangedField } from '../../shared/energy'
import { profileSnapshot, serverToday } from '../profile'
import { uid } from '../auth/user'

const optText = z
  .string()
  .trim()
  .max(2000)
  .nullish()
  .transform((v) => v || null)

const ranged = (k: RangedField) => z.number().min(PROFILE_RANGES[k][0]).max(PROFILE_RANGES[k][1])

const profileInput = z.object({
  birthDate: z.string().refine((d) => plausibleBirthDate(d, serverToday()), 'birth_date_implausible'),
  sex: z.enum(['m', 'f']),
  heightCm: ranged('heightCm'),
  activityLevel: z.enum(ACTIVITY_LEVELS),
  goal: z.enum(GOALS),
  rateKgPerWeek: ranged('rateKgPerWeek').nullish(),
  targetWeightKg: ranged('targetWeightKg').nullish(),
  excludedFoods: optText,
  foodPreferences: optText,
  nutritionNotes: optText,
  experience: z.enum(EXPERIENCE),
  trainingDaysPerWeek: ranged('trainingDaysPerWeek').int(),
  sessionMinutes: ranged('sessionMinutes').int(),
  trainingPlaces: z.array(z.enum(TRAINING_PLACES)),
  equipmentByPlace: z.object({
    casa: z.array(z.string().trim().min(1)).max(50).optional(),
    aperto: z.array(z.string().trim().min(1)).max(50).optional(),
  }),
  injuries: optText,
  trainingNotes: optText,
})

export const profileRoutes = new Hono()
  .get('/', (c) => c.json(profileSnapshot()))
  .put(
    '/',
    // The forms check the same limits field by field: a failure here is a bug or an old app, so a readable message, not "Errore 400".
    zValidator('json', profileInput, (r, c) => (r.success ? undefined : c.json({ error: 'profile_invalid' as const }, 400))),
    (c) => {
      const input = c.req.valid('json')
      db.insert(userProfile)
        .values({ ...input, userId: uid() })
        .onConflictDoUpdate({ target: userProfile.userId, set: { ...input, updatedAt: sql`(unixepoch())` } })
        .run()
      return c.json(profileSnapshot(), 200)
    },
  )
  // Drop the coach's correction: back to the computed target.
  .delete('/adjustment', (c) => {
    db.update(userProfile)
      .set({ kcalAdjustment: 0, kcalAdjustmentNote: null, updatedAt: sql`(unixepoch())` })
      .where(eq(userProfile.userId, uid()))
      .run()
    return c.json(profileSnapshot(), 200)
  })
