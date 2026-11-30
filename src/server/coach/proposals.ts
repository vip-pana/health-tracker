import { and, eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { aiProposals, coachMessages, userProfile, type AiProposal } from '../db/schema'
import { profileSnapshot, serverToday } from '../profile'
import { exercisesForCoach, recentSessions, userContext } from './context'
import { currentMonth, foodsForCoach, monthName, seasonOf } from './foods'
import { CoachError, chat, coachConfig, extractJson, type ChatMessage } from './llm'
import { applyNutrition, nutritionSystem, nutritionOutput, validateNutrition, type NutritionDraft } from './nutrition'
import { withKcal } from '../../shared/energy'
import { COACH_LIMITS } from './limits'
import { reviewFacts, type ReviewFacts } from './review'
import { applyTraining, programToEdit, trainingSystem, trainingOutput, validateTraining, type TrainingDraft } from './training'
import { uid } from '../auth/user'
import { coachText, replyLanguage, type Problem } from './texts'

const MAX_RETRIES = 2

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
          reps: [e.repsMin, e.repsMax],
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

type Outcome = { draft: NutritionDraft | TrainingDraft; explanation: string; warnings: string[] }

// Ask, validate, and on problems ask again with the list of problems (at most MAX_RETRIES times).
// All attempts share one deadline: when a correction runs out of time, the last usable draft is kept
// with its problems as warnings; with no usable draft the generation fails.
export async function generate(
  kind: ProposalKind,
  messages: ChatMessage[],
  opts: { model?: string; fetchFn?: typeof fetch; kcalTarget?: number | null; timeoutMs?: number } = {},
) {
  const deadline = Date.now() + (opts.timeoutMs ?? COACH_LIMITS.generationSeconds * 1000)
  const snap = profileSnapshot()
  const profile = snap.profile
  if (!profile || !snap.targets) throw new CoachError(coachText().errors.noProfile)
  const targets = opts.kcalTarget ? withKcal(snap.targets, opts.kcalTarget) : snap.targets
  const convo = [...messages]
  let last: Outcome | null = null
  let reply = ''
  let pending: Problem[] = []
  const keepLast = (attempts: number) => {
    if (!last) throw new CoachError(coachText().errors.noDraft)
    return { ...last, warnings: [...last.warnings, ...pending.map((p) => p.note)], reply, attempts }
  }
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const left = deadline - Date.now()
    if (left < 1000) {
      if (last) return keepLast(attempt)
      throw new CoachError(coachText().errors.late)
    }
    // Meal plans: no thinking. With the per-dish preparation the reasoning alone used up 8k+ tokens
    // (empty replies); without it the plan comes in ~30 s and ~5k tokens, and the validation loop
    // catches what is off. Programs keep thinking (shorter output, trickier constraints).
    const meals = kind === 'piano_alimentare'
    try {
      reply = await chat(convo, {
        model: opts.model ?? coachConfig().planModel,
        fetchFn: opts.fetchFn,
        thinking: !meals,
        maxTokens: meals ? 12000 : undefined,
        timeoutMs: left,
      })
    } catch (e) {
      // A correction that fails or times out still leaves the previous draft.
      if (last) return keepLast(attempt)
      throw e
    }
    let problems: Problem[]
    try {
      const raw = extractJson(reply)
      if (kind === 'piano_alimentare') {
        const parsed = nutritionOutput.parse(raw)
        const v = validateNutrition(parsed, targets, profile.excludedFoods)
        last = { draft: v.draft, explanation: parsed.explanation, warnings: v.warnings }
        problems = v.problems
      } else {
        const parsed = trainingOutput.parse(raw)
        const v = validateTraining(parsed, profile)
        last = { draft: v.draft, explanation: parsed.explanation, warnings: v.warnings }
        problems = v.problems
      }
    } catch (e) {
      problems = [
        { fix: `Your reply could not be used: ${(e as Error).message.slice(0, 500)}. Reply with the JSON object only.`, note: coachText().problems.unusable },
      ]
    }
    if (!problems.length) return { ...last!, reply, attempts: attempt + 1 }
    pending = problems
    if (attempt === MAX_RETRIES) return keepLast(attempt + 1)
    convo.push(
      { role: 'assistant', content: reply },
      { role: 'user', content: `Fix these problems and reply with the full corrected JSON:\n- ${problems.map((p) => p.fix).join('\n- ')}` },
    )
  }
  throw new CoachError('unreachable')
}

// Start a proposal in the background; the client polls it.
// `targetId`: the program the draft edits (approving updates it instead of creating a new one).
export function startProposal(kind: ProposalKind, request: string | null, origin: Origin = 'generazione', facts?: ReviewFacts, targetId?: number | null) {
  const messages = buildMessages(kind, request, origin, facts, targetId)
  const row = db
    .insert(aiProposals)
    .values({ userId: uid(), kind, origin, model: coachConfig().planModel, request, sent: messages, targetId: targetId ?? null })
    .returning()
    .get()
  void generate(kind, messages, { kcalTarget: facts?.suggestedKcalTarget })
    .then((r) =>
      db
        .update(aiProposals)
        .set({
          status: 'bozza',
          draft: r.draft,
          explanation: r.explanation,
          warnings: r.warnings,
          reply: r.reply,
          attempts: r.attempts,
          updatedAt: sql`(unixepoch())`,
        })
        // Not over a draft already marked failed (expired) or discarded meanwhile.
        .where(and(eq(aiProposals.id, row.id), eq(aiProposals.status, 'in_corso')))
        .run(),
    )
    .catch((e: Error) =>
      db
        .update(aiProposals)
        .set({ status: 'errore', error: e.message, updatedAt: sql`(unixepoch())` })
        .where(and(eq(aiProposals.id, row.id), eq(aiProposals.status, 'in_corso')))
        .run(),
    )
  return row
}

/**
 * A failed draft, asked again: a new generation with the same kind, request and origin (a review
 * recomputes its facts). It counts toward the daily limit like any other. The old one is marked
 * discarded and the chat card that followed it now follows the new one.
 */
export function retryProposal(p: AiProposal) {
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

export function approve(p: AiProposal) {
  const appliedId = p.kind === 'piano_alimentare' ? applyNutrition(p.draft as NutritionDraft) : applyTraining(p.draft as TrainingDraft, p.targetId)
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
  db.update(aiProposals)
    .set({ status: 'approvata', appliedId, updatedAt: sql`(unixepoch())` })
    .where(and(eq(aiProposals.userId, uid()), eq(aiProposals.id, p.id)))
    .run()
  return appliedId
}
