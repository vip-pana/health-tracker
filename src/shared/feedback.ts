// Reports the users send to the team (from the coach chat or from Impostazioni): what is wrong, what
// they would like, what they do not like. The admins read them in Impostazioni → Segnalazioni.

export const FEEDBACK_TYPES = ['problema', 'idea', 'non_mi_piace'] as const
export type FeedbackType = (typeof FEEDBACK_TYPES)[number]

export const FEEDBACK_STATUSES = ['nuova', 'vista', 'in_lavorazione', 'fatta', 'scartata'] as const
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number]

export const FEEDBACK_MAX = 2000

// The profile's free-text fields the coach may offer to add a note to ("Lo ricordo nel profilo?").
export const MEMORY_FIELDS = ['excludedFoods', 'foodPreferences', 'nutritionNotes', 'injuries', 'trainingNotes'] as const
