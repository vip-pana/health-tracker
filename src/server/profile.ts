import { and, desc, eq, gte } from 'drizzle-orm'
import { db } from './db/client'
import { bodyWeights, userProfile } from './db/schema'
import { addDays } from '../shared/nutrition'
import { energyTargets, withKcal } from '../shared/energy'
import { sessionKcal } from '../shared/training'
import { uid } from './auth/user'

// The local calendar day (the container runs with TZ=Europe/Rome): a meal at 00:30 belongs to the
// new day, not to yesterday as in UTC.
export const serverToday = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

export const getProfile = () => db.select().from(userProfile).where(eq(userProfile.userId, uid())).get() ?? null

// Body weight for calculations: mean of the weigh-ins in the 7 days up to the latest one,
// so a single noisy morning does not move the targets.
export function currentWeight() {
  const last = db.select().from(bodyWeights).where(eq(bodyWeights.userId, uid())).orderBy(desc(bodyWeights.date)).get()
  if (!last) return null
  const recent = db
    .select({ w: bodyWeights.weightKg })
    .from(bodyWeights)
    .where(and(eq(bodyWeights.userId, uid()), gte(bodyWeights.date, addDays(last.date, -6))))
    .all()
  const avg = recent.reduce((s, r) => s + r.w, 0) / recent.length
  return { weightKg: Math.round(avg * 10) / 10, asOf: last.date }
}

// Profile + weight + computed targets: the shared "who am I" used by the profile screen and the coach.
/**
 * The single source of the daily targets: computed from profile and weight (`base`), plus the
 * correction an approved coach review may have set (`targets` = what every screen uses).
 * Never below the basal metabolic rate.
 */
export function profileSnapshot(today = serverToday()) {
  const profile = getProfile()
  const weight = currentWeight()
  const base = profile && weight ? energyTargets({ ...profile, weightKg: weight.weightKg }, today) : null
  const adjustment = profile?.kcalAdjustment ?? 0
  const targets = base && adjustment ? withKcal(base, Math.max(base.bmr, base.kcalTarget + adjustment)) : base
  return { profile, weight, base, targets, adjustment: { kcal: adjustment, note: profile?.kcalAdjustmentNote ?? null } }
}

// Extra kcal of a training day when no finished session gives an estimate: a typical session of the profile.
export function defaultTrainingKcal() {
  const profile = getProfile()
  const weight = currentWeight()
  return profile && weight ? sessionKcal('pesi', profile.sessionMinutes, weight.weightKg) : 0
}
