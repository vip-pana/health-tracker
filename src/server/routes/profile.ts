import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { EXPERIENCE, TRAINING_PLACES, userProfile } from '../db/schema'
import { ACTIVITY_LEVELS, GOALS, plausibleBirthDate } from '../../shared/energy'
import { profileSnapshot, serverToday } from '../profile'
import { uid } from '../auth/user'

const optText = z
  .string()
  .trim()
  .max(2000)
  .nullish()
  .transform((v) => v || null)

const profileInput = z.object({
  birthDate: z.string().refine((d) => plausibleBirthDate(d, serverToday()), 'birth_date_implausible'),
  sex: z.enum(['m', 'f']),
  heightCm: z.number().min(100).max(250),
  activityLevel: z.enum(ACTIVITY_LEVELS),
  goal: z.enum(GOALS),
  rateKgPerWeek: z.number().min(0).max(2).nullish(),
  targetWeightKg: z.number().min(30).max(300).nullish(),
  excludedFoods: optText,
  foodPreferences: optText,
  nutritionNotes: optText,
  experience: z.enum(EXPERIENCE),
  trainingDaysPerWeek: z.number().int().min(0).max(7),
  sessionMinutes: z.number().int().min(10).max(240),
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
  .put('/', zValidator('json', profileInput), (c) => {
    const input = c.req.valid('json')
    db.insert(userProfile)
      .values({ ...input, userId: uid() })
      .onConflictDoUpdate({ target: userProfile.userId, set: { ...input, updatedAt: sql`(unixepoch())` } })
      .run()
    return c.json(profileSnapshot(), 200)
  })
  // Drop the coach's correction: back to the computed target.
  .delete('/adjustment', (c) => {
    db.update(userProfile)
      .set({ kcalAdjustment: 0, kcalAdjustmentNote: null, updatedAt: sql`(unixepoch())` })
      .where(eq(userProfile.userId, uid()))
      .run()
    return c.json(profileSnapshot(), 200)
  })
