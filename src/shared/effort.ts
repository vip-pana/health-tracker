// Perceived effort of a session (RPE 1–10), shown in words wherever a fatigue value appears (the
// words are in the dictionaries, labels.effort). The step 1–10 for a stored value, null if unrated.
export function effortStep(rpe: number | null | undefined) {
  if (rpe == null) return null
  return Math.min(10, Math.max(1, Math.round(rpe)))
}
