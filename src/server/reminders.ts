import { and, desc, eq, isNotNull } from 'drizzle-orm'
import { db } from './db/client'
import { aiProposals, bodyWeights, diaryDays, diaryEntries, planSchedule, programDays, reminderSettings, workoutSessions } from './db/schema'
import { asUser, uid } from './auth/user'
import { locale, withLocale } from './i18n'
import { sendPush, type PushMessage } from './push'
import { serverToday, profileSnapshot } from './profile'
import { activePlan } from './plans'
import { activeProgramId } from './training'
import { isCoachEnabled } from './coach/llm'
import { MEAL_SLOTS, SLOT_LABELS, addDays, weekdayOf, type MealSlot } from '../shared/nutrition'
import { REMINDER_KINDS, minutesOf, withDefaults, type ReminderConfig, type ReminderKind } from '../shared/reminders'
import type { Locale } from '../shared/i18n'

/*
  Daily reminders, so the app is not forgotten: each one the user switched on is checked once a day
  at its time (server clock, TZ=Europe/Rome) and sent as Web Push only if the thing is still to do
  (no weigh-in today, planned meals not logged, the program's workout for today not started, no
  weekly review on Sunday). A tick every minute; after a restart a reminder still goes out if its
  time passed less than LATE_MIN minutes ago.
*/

const LATE_MIN = 120
// Seconds the push service keeps a reminder for an offline phone: after that it is stale.
const TTL = 60 * 60

const SLOT_EN: Record<MealSlot, string> = { colazione: 'Breakfast', spuntino: 'Snack', pranzo: 'Lunch', merenda: 'Afternoon snack', cena: 'Dinner' }

const TEXT: Record<Locale, Record<ReminderKind, { title: string; body: (detail: string) => string }> & { list: (slots: MealSlot[]) => string }> = {
  it: {
    weigh: { title: 'Pesata', body: () => 'Oggi non ti sei ancora pesato: ci vogliono dieci secondi.' },
    meals: { title: 'Diario', body: (d) => (d ? `Da segnare: ${d}.` : 'Oggi non hai ancora segnato niente nel diario.') },
    workout: { title: 'Allenamento', body: (d) => `Oggi tocca a ${d}.` },
    review: { title: 'Revisione settimanale', body: () => 'È domenica: fai il punto della settimana con il coach.' },
    list: (slots) => slots.map((s) => SLOT_LABELS[s].toLowerCase()).join(', '),
  },
  en: {
    weigh: { title: 'Weigh-in', body: () => 'You have not weighed in today yet: it takes ten seconds.' },
    meals: { title: 'Diary', body: (d) => (d ? `Still to log: ${d}.` : 'Nothing logged in the diary today yet.') },
    workout: { title: 'Workout', body: (d) => `Today: ${d}.` },
    review: { title: 'Weekly review', body: () => 'It is Sunday: go over the week with the coach.' },
    list: (slots) => slots.map((s) => SLOT_EN[s].toLowerCase()).join(', '),
  },
}

const URL: Record<ReminderKind, string> = { weigh: '/progressi', meals: '/alimentazione', workout: '/allenamento', review: '/coach/chat' }

// What is still to do on a day for each reminder, as the detail for its text; null = nothing to remind.
// `now`: when it is checked (a day ahead, for the iOS app's schedule, is checked as of its start).
const CHECKS: Record<ReminderKind, (today: string, now: Date) => string | null> = {
  weigh: (today) =>
    db
      .select({ id: bodyWeights.id })
      .from(bodyWeights)
      .where(and(eq(bodyWeights.userId, uid()), eq(bodyWeights.date, today)))
      .get()
      ? null
      : '',
  meals: (today) => {
    const logged = new Set(
      db
        .select({ slot: diaryEntries.mealSlot })
        .from(diaryEntries)
        .where(and(eq(diaryEntries.userId, uid()), eq(diaryEntries.date, today)))
        .all()
        .map((e) => e.slot),
    )
    const plan = activePlan()
    // No plan: only an empty diary is worth a reminder.
    if (!plan) return logged.size ? null : ''
    const skipped = db
      .select({ skipped: diaryDays.skippedSlots })
      .from(diaryDays)
      .where(and(eq(diaryDays.userId, uid()), eq(diaryDays.date, today)))
      .get()?.skipped
    const planned = new Set(
      db
        .select({ slot: planSchedule.mealSlot })
        .from(planSchedule)
        .where(and(eq(planSchedule.userId, uid()), eq(planSchedule.planId, plan.id), eq(planSchedule.weekday, weekdayOf(today))))
        .all()
        .map((s) => s.slot),
    )
    const missing = MEAL_SLOTS.filter((s) => planned.has(s) && !logged.has(s) && !skipped?.includes(s))
    return missing.length ? TEXT[locale()].list(missing) : null
  },
  // Only on the weekdays the active program assigns a day to; any session today (a free one too) counts.
  workout: (today) => {
    const programId = activeProgramId()
    if (!programId) return null
    const day = db
      .select({ name: programDays.name })
      .from(programDays)
      .where(and(eq(programDays.userId, uid()), eq(programDays.programId, programId), eq(programDays.weekday, weekdayOf(today))))
      .get()
    if (!day) return null
    const done = db
      .select({ id: workoutSessions.id })
      .from(workoutSessions)
      .where(and(eq(workoutSessions.userId, uid()), eq(workoutSessions.date, today), isNotNull(workoutSessions.startedAt)))
      .get()
    return done ? null : day.name
  },
  // Sundays, like the card in Oggi: not if a review was started in the last 6 days.
  review: (today, now) => {
    if (weekdayOf(today) !== 7 || !isCoachEnabled() || !profileSnapshot(today).targets) return null
    const last = db
      .select({ at: aiProposals.createdAt })
      .from(aiProposals)
      .where(and(eq(aiProposals.userId, uid()), eq(aiProposals.origin, 'revisione')))
      .orderBy(desc(aiProposals.id))
      .get()
    return last && now.getTime() - last.at.getTime() < 6 * 86_400_000 ? null : ''
  },
}

const reminderText = (kind: ReminderKind, detail: string) => {
  const text = TEXT[locale()][kind]
  return { title: text.title, body: text.body(detail), url: URL[kind] }
}

/*
  The iOS app has no Web Push: it schedules the reminders itself as local notifications (web
  lib/reminders.ts), from this list of the next `days` days. Each one is checked like the server's
  (today as of now, a later day as of its start: nothing logged there yet), so whatever is already done
  is left out; the app asks again whenever something may have changed.
*/
export function upcomingReminders(days: number, now = new Date()) {
  const config = withDefaults(db.select().from(reminderSettings).where(eq(reminderSettings.userId, uid())).get()?.config)
  const today = serverToday(now)
  const out: { kind: ReminderKind; at: number; title: string; body: string; url: string }[] = []
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i)
    const [y, m, d] = date.split('-').map(Number) as [number, number, number]
    for (const kind of REMINDER_KINDS) {
      if (!config[kind].on) continue
      const minutes = minutesOf(config[kind].time)
      const at = new Date(y, m - 1, d, Math.floor(minutes / 60), minutes % 60)
      if (at <= now) continue
      const detail = CHECKS[kind](date, i === 0 ? now : new Date(y, m - 1, d))
      if (detail !== null) out.push({ kind, at: at.getTime(), ...reminderText(kind, detail) })
    }
  }
  return out
}

// The reminders of the signed-in user whose time has come today and have not been checked yet.
function dueKinds(config: ReminderConfig, sent: Partial<Record<ReminderKind, string>>, now: Date) {
  const today = serverToday(now)
  const minutes = now.getHours() * 60 + now.getMinutes()
  return REMINDER_KINDS.filter((k) => {
    const r = config[k]
    if (!r.on || sent[k] === today) return false
    const at = minutesOf(r.time)
    return minutes >= at && minutes < at + LATE_MIN
  })
}

// Kinds whose time today has already passed: saving at 22:00 must not fire a 21:30 reminder at once.
export const passedToday = (config: ReminderConfig, now = new Date()) => {
  const minutes = now.getHours() * 60 + now.getMinutes()
  return REMINDER_KINDS.filter((k) => minutesOf(config[k].time) <= minutes)
}

type Send = Parameters<typeof sendPush>[1]

async function remindUser(row: typeof reminderSettings.$inferSelect, now: Date, send?: Send) {
  const due = dueKinds(withDefaults(row.config), row.sent, now)
  if (!due.length) return []
  const today = serverToday(now)
  // Marked first: a failing check or push must not repeat every minute.
  db.update(reminderSettings)
    .set({ sent: { ...row.sent, ...Object.fromEntries(due.map((k) => [k, today])) } })
    .where(eq(reminderSettings.userId, uid()))
    .run()
  const sent: ReminderKind[] = []
  for (const kind of due) {
    const detail = CHECKS[kind](today, now)
    if (detail === null) continue
    const message: PushMessage = { ...reminderText(kind, detail), tag: `reminder-${kind}` }
    if ((await sendPush(message, send, TTL)) > 0) sent.push(kind)
  }
  return sent
}

/** One tick: every user's due reminders. Returns what was sent, by user (for tests and logs). */
export async function runReminders(now = new Date(), send?: Send) {
  const out: Record<number, ReminderKind[]> = {}
  for (const row of db.select().from(reminderSettings).all()) {
    try {
      const sent = await asUser(row.userId, () => withLocale(row.locale, () => remindUser(row, now, send)))
      if (sent.length) out[row.userId] = sent
    } catch (e) {
      console.error(`reminders for user ${row.userId} failed`, e)
    }
  }
  return out
}

export function startReminders() {
  const tick = () => void runReminders().catch((e) => console.error('reminders failed', e))
  // On the minute, then every minute.
  setTimeout(
    () => {
      tick()
      setInterval(tick, 60_000)
    },
    60_000 - (Date.now() % 60_000) + 1000,
  )
}
