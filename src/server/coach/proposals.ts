import { and, eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { aiProposals, coachMessages, userProfile, type AiProposal } from '../db/schema'
import { profileSnapshot, serverToday } from '../profile'
import { exercisesForCoach, recentSessions, userContext } from './context'
import { currentMonth, foodsForCoach, monthName, seasonOf } from './foods'
import { CoachError, type ChatMessage } from './llm'
import { applyNutrition, nutritionSystem, nutritionOutput, validateNutrition, type NutritionDraft } from './nutrition'
import { withKcal } from '../../shared/energy'
import { askForDraft, startInBackground } from './generation'
import { reviewFacts, type ReviewFacts } from './review'
import { applyTraining, programToEdit, trainingSystem, trainingOutput, validateTraining, type TrainingDraft } from './training'
import { uid } from '../auth/user'
import { applyImport, correctImport, type ImportDraft } from './import'
import { correctPlanImport } from './plan-import'
import { coachText, replyLanguage } from './texts'

export type ProposalKind = AiProposal['kind']
type Origin = AiProposal['origin']

// Compact view of the current plan/program for the prompt (names, quantities, kcal).
function compactContext() {
  const ctx = userContext()
  return {
    ...ctx,
    activePlan: ctx.activePlan && {
      name: ctx.activePlan.plan.name,
      options: ctx.activePlan.slots.flatMap((s) =>
        s.options.map((o) => ({
          meal: s.slot,
          name: o.name,
          kcal: Math.round(o.totals.kcal),
          items: o.items.map((i) => `${i.quantity}${i.baseUnit} ${i.name}`),
        })),
      ),
    },
    activeProgram: ctx.activeProgram && {
      name: ctx.activeProgram.program.name,
      days: ctx.activeProgram.days.map((d) => ({
        name: d.name,
        weekday: d.weekday,
        exercises: d.exercises.map((e) => ({
          id: e.exerciseId,
          name: e.exercise.name,
          sets: e.sets,
          reps: e.repsBySet ? e.repsBySet.join('-') : [e.repsMin, e.repsMax],
          km: e.distanceKm,
          min: e.durationMin,
        })),
      })),
    },
  }
}

export function buildMessages(kind: ProposalKind, request: string | null, origin: Origin, facts?: ReviewFacts, targetId?: number | null): ChatMessage[] {
  const ctx = compactContext()
  const targets = ctx.targets && facts?.suggestedKcalTarget ? withKcal(ctx.targets, facts.suggestedKcalTarget) : ctx.targets
  // A program to edit (asked from its own "Chiedi al coach"): the whole of it, every row with its numbers.
  const editing = kind === 'scheda' && targetId ? programToEdit(targetId) : null
  const data =
    kind === 'piano_alimentare'
      ? { PERSON: ctx }
      : { PERSON: ctx, EXERCISES: exercisesForCoach(), ...(editing ? { EDITING: editing, RECENT_SESSIONS: recentSessions() } : {}) }
  const task = editing
    ? `Edit the training program in EDITING (the person's program "${editing.name}", given in full). Change ONLY what the person asks; keep everything else exactly as it is: the same days in the same order with the same names and weekdays, the same exercises with the same numbers (sets, reps, rest, loads, cardio values, minLevel/maxLevel, notes), the same name, goal, weeks and notes. What can change, when asked: exercises (swap one for another from EXERCISES, preferring the same movement pattern; add or remove one; their numbers, versions and order) and days (weekday, order, names, adding or removing one). When a day moves, place it using RECENT_SESSIONS and the other days: at least one day between days that load the same muscles, no hard day right after a long run. Reply with the whole program, not only the changes, and say in "explanation" what you changed and why.`
    : origin === 'revisione'
      ? `Weekly review. Look at PERSON.history (weight trend vs the goal pace, adherence, sessions, RPE) and the current ${kind === 'piano_alimentare' ? 'activePlan' : 'activeProgram'}. Produce an improved version: keep what works, change only what the data says should change, and explain the changes in "explanation".`
      : `Build a new ${kind === 'piano_alimentare' ? 'weekly meal plan' : 'training program'} for PERSON.`
  return [
    { role: 'system', content: (kind === 'piano_alimentare' ? nutritionSystem : trainingSystem)(replyLanguage()) },
    {
      role: 'user',
      content: [
        task,
        request ? `The person asks: "${request}"` : null,
        facts ? `REVIEW_FACTS (computed by the app, trust these numbers): ${JSON.stringify(facts)}` : null,
        kind === 'piano_alimentare' ? `Daily targets: ${JSON.stringify(targets)}` : null,
        JSON.stringify(data),
        kind === 'piano_alimentare' ? `SEASON: it is ${monthName(currentMonth())}, ${seasonOf(currentMonth())} in Italy.` : null,
        kind === 'piano_alimentare' ? `FOODS (id | name | nutrition per 100 | piece), fruit and vegetables in season only:\n${foodsForCoach()}` : null,
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
  ]
}

// The coach's own drafts: a meal plan checked against the targets, a program against the profile.
export async function generate(
  kind: ProposalKind,
  messages: ChatMessage[],
  opts: { model?: string; fetchFn?: typeof fetch; kcalTarget?: number | null; timeoutMs?: number } = {},
) {
  const snap = profileSnapshot()
  const profile = snap.profile
  if (!profile || !snap.targets) throw new CoachError(coachText().errors.noProfile)
  const targets = opts.kcalTarget ? withKcal(snap.targets, opts.kcalTarget) : snap.targets
  const ask = { model: opts.model, fetchFn: opts.fetchFn, timeoutMs: opts.timeoutMs }
  // No thinking for either. Meal plans: with the per-dish preparation the reasoning alone used up 8k+
  // tokens (empty replies). Programs, measured 2026-12-01: glm5.2, qwen3.8-27b and qwen3.5-122b all
  // spent the whole 8k on reasoning in the first attempt (no program; GLM and Qwen 3.8 then ran out of
  // time and failed); without it qwen3.5-122b writes one in ~20 s a call, and the validation loop catches what is off.
  if (kind === 'piano_alimentare')
    return askForDraft<NutritionDraft | TrainingDraft>(
      messages,
      (raw) => {
        const parsed = nutritionOutput.parse(raw)
        return { ...validateNutrition(parsed, targets, profile.excludedFoods), explanation: parsed.explanation }
      },
      { ...ask, thinking: false, maxTokens: 12000 },
    )
  return askForDraft<NutritionDraft | TrainingDraft>(
    messages,
    (raw) => {
      const parsed = trainingOutput.parse(raw)
      return { ...validateTraining(parsed, profile), explanation: parsed.explanation }
    },
    { ...ask, thinking: false, maxTokens: 12000 },
  )
}

// Start a proposal in the background; the client polls it.
// `targetId`: the program the draft edits (approving updates it instead of creating a new one).
export function startProposal(kind: ProposalKind, request: string | null, origin: Origin = 'generazione', facts?: ReviewFacts, targetId?: number | null) {
  const messages = buildMessages(kind, request, origin, facts, targetId)
  return startInBackground({ kind, origin, request, sent: messages, targetId: targetId ?? null }, () =>
    generate(kind, messages, { kcalTarget: facts?.suggestedKcalTarget }),
  )
}

/**
 * A failed draft, asked again: a new generation with the same kind, request and origin (a review
 * recomputes its facts). It counts toward the daily limit like any other. The old one is marked
 * discarded and the chat card that followed it now follows the new one.
 */
export function retryProposal(p: AiProposal) {
  // An import is asked again with its own conversation (the PDF text is in it).
  if (p.origin === 'importazione') return p.kind === 'piano_alimentare' ? correctPlanImport(p, null) : correctImport(p, null)
  const row = startProposal(p.kind, p.request, p.origin, p.origin === 'revisione' ? reviewFacts() : undefined, p.targetId)
  db.update(aiProposals)
    .set({ status: 'scartata', updatedAt: sql`(unixepoch())` })
    .where(and(eq(aiProposals.userId, uid()), eq(aiProposals.id, p.id)))
    .run()
  db.update(coachMessages)
    .set({ proposalId: row.id })
    .where(and(eq(coachMessages.userId, uid()), eq(coachMessages.proposalId, p.id)))
    .run()
  return row
}

export const getProposal = (id: number) =>
  db
    .select()
    .from(aiProposals)
    .where(and(eq(aiProposals.userId, uid()), eq(aiProposals.id, id)))
    .get()

export function approve(p: AiProposal, opts: { dietitianTarget?: boolean } = {}) {
  const appliedId =
    p.kind === 'piano_alimentare'
      ? applyNutrition(p.draft as NutritionDraft)
      : p.origin === 'importazione'
        ? applyImport(p.draft as ImportDraft)
        : applyTraining(p.draft as TrainingDraft, p.targetId)
  // A review that moved the kcal target becomes the profile's adjustment over the computed target.
  if (p.kind === 'piano_alimentare' && p.origin === 'revisione') {
    const { base, profile } = profileSnapshot()
    const draft = p.draft as NutritionDraft
    if (base && profile) {
      const kcal = Math.round(draft.kcalTarget - base.kcalTarget)
      db.update(userProfile)
        .set({
          kcalAdjustment: kcal,
          kcalAdjustmentNote: kcal ? coachText().adjustmentNote(serverToday(), kcal) : null,
          updatedAt: sql`(unixepoch())`,
        })
        .where(and(eq(userProfile.userId, uid()), eq(userProfile.id, profile.id)))
        .run()
    }
  }
  // An imported meal plan, when the person chooses so: the nutritionist's daily kcal become the target
  // (an adjustment over the computed one, as a review's; profileSnapshot keeps it above the basal).
  if (p.kind === 'piano_alimentare' && p.origin === 'importazione' && opts.dietitianTarget) {
    const { base, profile } = profileSnapshot()
    const kcal = (p.draft as NutritionDraft).dietitianKcal
    if (base && profile && kcal) {
      const delta = Math.round(kcal - base.kcalTarget)
      db.update(userProfile)
        .set({ kcalAdjustment: delta, kcalAdjustmentNote: delta ? coachText().dietitianNote(serverToday(), delta) : null, updatedAt: sql`(unixepoch())` })
        .where(and(eq(userProfile.userId, uid()), eq(userProfile.id, profile.id)))
        .run()
    }
  }
  db.update(aiProposals)
    .set({ status: 'approvata', appliedId, updatedAt: sql`(unixepoch())` })
    .where(and(eq(aiProposals.userId, uid()), eq(aiProposals.id, p.id)))
    .run()
  return appliedId
}
