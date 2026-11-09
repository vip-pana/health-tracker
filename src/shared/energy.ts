// Energy needs and default macros from the profile. Deterministic on purpose: the AI coach
// receives these numbers as constraints, it never computes them.

export const ACTIVITY_LEVELS = ['sedentario', 'leggero', 'moderato', 'attivo', 'molto_attivo'] as const
export type ActivityLevel = (typeof ACTIVITY_LEVELS)[number]

// Activity outside training (job, steps). Training is added on top on training days.
export const ACTIVITY: Record<ActivityLevel, { factor: number; label: string }> = {
  sedentario: { factor: 1.2, label: 'Sedentario (scrivania, pochi passi)' },
  leggero: { factor: 1.375, label: 'Leggero (in piedi spesso, 6–8k passi)' },
  moderato: { factor: 1.55, label: 'Moderato (10k passi, lavoro attivo)' },
  attivo: { factor: 1.725, label: 'Attivo (lavoro fisico)' },
  molto_attivo: { factor: 1.9, label: 'Molto attivo (lavoro fisico pesante)' },
}

export const GOALS = ['dimagrire', 'mantenere', 'massa', 'ricomposizione'] as const
export type Goal = (typeof GOALS)[number]

export const GOAL_LABELS: Record<Goal, string> = {
  dimagrire: 'Dimagrire',
  mantenere: 'Mantenere',
  massa: 'Aumentare massa',
  ricomposizione: 'Ricomposizione',
}

// Default pace in kg/week when the profile does not set one.
export const DEFAULT_RATE: Record<Goal, number> = { dimagrire: 0.5, mantenere: 0, massa: 0.25, ricomposizione: 0 }

// The ranges the server accepts. The forms check them on the step that asks, so a typo (height in metres,
// 300 minutes) shows next to its field instead of failing the final save.
export const PROFILE_RANGES = {
  heightCm: [100, 250],
  weightKg: [20, 400],
  rateKgPerWeek: [0, 2],
  targetWeightKg: [30, 300],
  trainingDaysPerWeek: [0, 7],
  sessionMinutes: [10, 240],
} as const
export type RangedField = keyof typeof PROFILE_RANGES
export const inRange = (k: RangedField, v: number) => v >= PROFILE_RANGES[k][0] && v <= PROFILE_RANGES[k][1]

const KCAL_PER_KG = 7700
const PROTEIN_G_PER_KG: Record<Goal, number> = { dimagrire: 2, mantenere: 1.6, massa: 1.8, ricomposizione: 2.2 }

export type EnergyInput = {
  sex: 'm' | 'f'
  birthDate: string
  heightCm: number
  weightKg: number
  activityLevel: ActivityLevel
  goal: Goal
  rateKgPerWeek: number | null
}

export type EnergyResult = {
  age: number
  bmr: number
  tdee: number
  kcalTarget: number
  // Signed daily change vs TDEE actually applied (after safety limits).
  dailyDelta: number
  rateKgPerWeek: number
  protein: number
  carbs: number
  fat: number
  warnings: string[]
}

export function ageOn(birthDate: string, today: string) {
  const [by, bm, bd] = birthDate.split('-').map(Number) as [number, number, number]
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number]
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0)
}

// A birth date the formulas can work with (iOS date pickers start on today: age 0).
export const plausibleBirthDate = (birthDate: string, today: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return false
  const age = ageOn(birthDate, today)
  return age >= 14 && age <= 100
}

// Mifflin-St Jeor.
export const bmrOf = (sex: 'm' | 'f', weightKg: number, heightCm: number, age: number) => 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'm' ? 5 : -161)

/**
 * Daily target with safety limits enforced here, not left to the user or the AI:
 * - never below BMR;
 * - weight loss at most 1% of body weight per week;
 * - surplus at most +15% of TDEE.
 */
export function energyTargets(p: EnergyInput, today: string): EnergyResult {
  const warnings: string[] = []
  const age = ageOn(p.birthDate, today)
  const bmr = bmrOf(p.sex, p.weightKg, p.heightCm, age)
  const tdee = bmr * ACTIVITY[p.activityLevel].factor
  let rate = Math.abs(p.rateKgPerWeek ?? DEFAULT_RATE[p.goal])

  let delta = 0
  if (p.goal === 'dimagrire') {
    const maxRate = p.weightKg * 0.01
    if (rate > maxRate) {
      warnings.push(`Ritmo ridotto a ${maxRate.toFixed(1)} kg/settimana (massimo 1% del peso).`)
      rate = maxRate
    }
    delta = -(rate * KCAL_PER_KG) / 7
  } else if (p.goal === 'massa') {
    delta = (rate * KCAL_PER_KG) / 7
    if (delta > tdee * 0.15) {
      delta = tdee * 0.15
      rate = (delta * 7) / KCAL_PER_KG
      warnings.push(`Surplus limitato al 15% del fabbisogno (${Math.round(delta)} kcal).`)
    }
  } else if (p.goal === 'ricomposizione') {
    // Small deficit: enough to lose fat slowly while protein and training build muscle.
    delta = -tdee * 0.1
    rate = (-delta * 7) / KCAL_PER_KG
  } else {
    rate = 0
  }

  let kcal = tdee + delta
  if (kcal < bmr) {
    warnings.push('Target alzato al metabolismo basale (sotto non si scende): il ritmo reale è più lento.')
    kcal = bmr
    delta = kcal - tdee
    rate = (-delta * 7) / KCAL_PER_KG
  }
  kcal = Math.round(kcal / 10) * 10

  const protein = Math.round(PROTEIN_G_PER_KG[p.goal] * p.weightKg)
  const fat = Math.round(Math.max(0.8 * p.weightKg, (kcal * 0.25) / 9))
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4))
  if (carbs < 100) warnings.push('Carboidrati sotto i 100 g: valuta un target meno aggressivo.')

  return {
    age,
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    kcalTarget: kcal,
    dailyDelta: Math.round(delta),
    rateKgPerWeek: Math.round(rate * 100) / 100,
    protein,
    carbs,
    fat,
    warnings,
  }
}

// Same targets with a different kcal: protein and fat stay, carbs absorb the difference.
export function withKcal(t: EnergyResult, kcal: number): EnergyResult {
  return { ...t, kcalTarget: kcal, carbs: Math.max(0, Math.round((kcal - t.protein * 4 - t.fat * 9) / 4)) }
}
