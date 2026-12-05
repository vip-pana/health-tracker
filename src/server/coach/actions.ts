import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db } from '../db/client'
import { userProfile } from '../db/schema'
import { uid } from '../auth/user'
import { createFeedback } from '../feedback'
import { coachText } from './texts'
import { serverToday } from '../profile'
import { addDays } from '../../shared/nutrition'
import { ACTIVITY_IDS } from '../../shared/training'
import { FEEDBACK_MAX, FEEDBACK_TYPES, MEMORY_FIELDS } from '../../shared/feedback'
import { PROFILE_RANGES } from '../../shared/energy'

/*
  What the coach can do from the chat besides drafts and meals, each as a card the user checks and confirms
  (nothing happens before): a note to keep in the profile, a weigh-in, an activity done outside the program,
  a report to the team. The model asks for one with its AZIONE line; the card is a `confirm` row.
*/

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const text = (max: number) => z.string().trim().min(1).max(max)

export const confirmActions = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('profilo'), field: z.enum(MEMORY_FIELDS), text: text(300) }),
  z.object({ kind: z.literal('peso'), date: isoDay, kg: z.number().min(PROFILE_RANGES.weightKg[0]).max(PROFILE_RANGES.weightKg[1]) }),
  z.object({
    kind: z.literal('attivita'),
    date: isoDay,
    activity: z.enum(ACTIVITY_IDS),
    minutes: z.number().min(1).max(600),
    km: z.number().min(0).max(300).nullish(),
    rpe: z.number().min(1).max(10).nullish(),
  }),
  z.object({ kind: z.literal('segnalazione'), type: z.enum(FEEDBACK_TYPES), text: text(FEEDBACK_MAX) }),
])
export type ConfirmAction = z.infer<typeof confirmActions>

/** A confirm card's data: what the coach offered (the user may change it), and whether it is done. */
export type ChatConfirm = ConfirmAction & { done: boolean }

// The same day rule as meals: today unless they said another, at most a week back.
const clampDate = (date: string, today = serverToday()) => (date > today ? today : date < addDays(today, -7) ? addDays(today, -7) : date)

/** The card for what the model asked for: dates brought within the last week, numbers rounded. */
export function confirmCard(act: ConfirmAction): ChatConfirm {
  if (act.kind === 'peso') return { ...act, date: clampDate(act.date), kg: Math.round(act.kg * 10) / 10, done: false }
  if (act.kind === 'attivita') return { ...act, date: clampDate(act.date), minutes: Math.round(act.minutes), done: false }
  return { ...act, done: false }
}

/** One line saying what the card is about, in the user's language: the chat history and the chat list read it. */
export function confirmSummary(c: ConfirmAction) {
  const t = coachText().confirm
  if (c.kind === 'profilo') return t.memory(t.fields[c.field], c.text)
  if (c.kind === 'peso') return t.weight(c.kg, c.date)
  if (c.kind === 'attivita') return t.activity(t.activities[c.activity], c.minutes, c.km ?? null)
  return t.report(t.reportTypes[c.type], c.text.length > 80 ? `${c.text.slice(0, 80)}…` : c.text)
}

// The longest a profile text field can be (the same as routes/profile.ts).
const PROFILE_TEXT_MAX = 2000

// Adds a line to a free-text profile field, unless it is already there. Never cuts what the user wrote:
// a field already full is an error the card shows.
function remember(field: (typeof MEMORY_FIELDS)[number], line: string): true | 'no_profile' | 'profile_field_full' {
  const mine = eq(userProfile.userId, uid())
  const row = db.select().from(userProfile).where(mine).get()
  if (!row) return 'no_profile'
  const before = row[field]?.trim() ?? ''
  if (before.toLowerCase().includes(line.toLowerCase())) return true
  const next = before ? `${before}\n${line}` : line
  if (next.length > PROFILE_TEXT_MAX) return 'profile_field_full'
  db.update(userProfile)
    .set({ [field]: next, updatedAt: new Date() })
    .where(mine)
    .run()
  return true
}

/**
 * The user confirmed the card, possibly after changing it (`edited`, same kind). The profile note and the
 * report are done here; the weigh-in and the activity the page has already saved through their own routes
 * (the same checks and side effects as anywhere else in the app), so here they are only recorded.
 * Returns the card's new data, or an error code.
 */
export function applyConfirm(card: ChatConfirm, edited: ConfirmAction, device: string | null): ChatConfirm | 'no_profile' | 'profile_field_full' {
  if (card.kind === 'profilo' && edited.kind === 'profilo') {
    const saved = remember(edited.field, edited.text)
    if (saved !== true) return saved
  }
  if (edited.kind === 'segnalazione') createFeedback({ type: edited.type, text: edited.text, source: 'chat', page: '/coach/chat', device })
  return { ...edited, done: true }
}
