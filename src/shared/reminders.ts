// Daily reminders sent by the server as Web Push (server/reminders.ts). Pure: shared with the web app.

export const REMINDER_KINDS = ['weigh', 'meals', 'workout', 'review'] as const
export type ReminderKind = (typeof REMINDER_KINDS)[number]

export type Reminder = { on: boolean; time: string }
export type ReminderConfig = Record<ReminderKind, Reminder>

export const DEFAULT_REMINDERS: ReminderConfig = {
  weigh: { on: false, time: '08:00' },
  meals: { on: false, time: '21:30' },
  workout: { on: false, time: '18:00' },
  review: { on: false, time: '18:00' },
}

// "HH:MM", 24-hour.
export const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

// A stored config with any kind missing (added later) filled from the defaults.
export const withDefaults = (config: Partial<ReminderConfig> | null | undefined): ReminderConfig =>
  Object.fromEntries(REMINDER_KINDS.map((k) => [k, { ...DEFAULT_REMINDERS[k], ...config?.[k] }])) as ReminderConfig
