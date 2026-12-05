import { Hono, type Context } from 'hono'
import { MEAL_SLOTS } from '../../shared/nutrition'
import { zValidator } from '@hono/zod-validator'
import { streamSSE } from 'hono/streaming'
import { z } from 'zod'
import { and, desc, eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { aiProposals, workoutSessions } from '../db/schema'
import { profileSnapshot } from '../profile'
import { CoachError, coachConfig, isCoachEnabled } from '../coach/llm'
import { estimateMeal } from '../coach/estimate'
import { approve, getProposal, retryProposal, startProposal } from '../coach/proposals'
import { reviewFacts } from '../coach/review'
import { draftShopping, type NutritionDraft } from '../coach/nutrition'
import { COACH_LIMITS, coachBusy, expireStale, proposalBlock, proposalsToday, takeQuickCall } from '../coach/limits'
import {
  acceptSuggestion,
  confirmChat,
  deleteChat,
  mealLogged,
  latestChat,
  listChats,
  listMessages,
  newChat,
  ownChat,
  renameChat,
  runAction,
  sendMessage,
} from '../coach/chat'
import { uid } from '../auth/user'
import { correctImport, startImport } from '../coach/import'
import { correctPlanImport, startPlanImport } from '../coach/plan-import'
import { IMPORT_IMAGES_MAX, IMPORT_TEXT_MAX } from '../../shared/training'
import { readProgramImages } from '../coach/read'
import { coachText } from '../coach/texts'
import { confirmActions } from '../coach/actions'
import { deviceLabel } from '../auth/device'
import { applySessionSwaps, listSessionMessages, sendSessionMessage } from '../coach/session'

const idParam = z.object({ id: z.coerce.number().int().positive() })
const KINDS = ['piano_alimentare', 'scheda'] as const

// Light rows for lists: no prompt or raw reply.
const listFields = {
  id: aiProposals.id,
  kind: aiProposals.kind,
  origin: aiProposals.origin,
  status: aiProposals.status,
  model: aiProposals.model,
  request: aiProposals.request,
  error: aiProposals.error,
  appliedId: aiProposals.appliedId,
  createdAt: aiProposals.createdAt,
}

/*
  Server-sent events: "delta" with each piece of the reply as the model writes it, then "done" with the saved
  answer, or "error". The answer is saved even if the app is closed halfway. `first`: an event sent before the
  reply (the id of a conversation the message started).
*/
function replyStream(c: Context, reply: (onDelta: (text: string) => void) => Promise<unknown>, first?: { event: string; data: unknown }) {
  return streamSSE(c, async (stream) => {
    // Writes go one after the other; a closed connection only stops the writes, not the reply.
    let queue = Promise.resolve()
    const send = (event: string, data: unknown) => {
      queue = queue.then(() => (stream.aborted ? undefined : stream.writeSSE({ event, data: JSON.stringify(data) }))).catch(() => {})
    }
    if (first) send(first.event, first.data)
    try {
      send('done', await reply((text) => send('delta', text)))
    } catch (e) {
      // The AI service's own messages are meant for the user; anything else (a database error…) stays in the log.
      if (e instanceof CoachError) send('error', { error: e.message })
      else {
        console.error('chat failed', e)
        send('error', { error: coachText().errors.generic })
      }
    }
    await queue
  })
}

const ownSession = (id: number) =>
  !!db
    .select({ id: workoutSessions.id })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, uid()), eq(workoutSessions.id, id)))
    .get()

export const coachRoutes = new Hono()
  // Estimate a described meal ("Descrivi" in Fuori piano). Counts against the chat's daily cap.
  .post('/estimate', zValidator('json', z.object({ text: z.string().trim().min(3).max(1000) })), async (c) => {
    if (!isCoachEnabled()) return c.json({ error: 'coach_disabled' }, 503)
    const limit = takeQuickCall('stima_pasto')
    if (limit) return c.json({ error: limit }, 429)
    try {
      return c.json(await estimateMeal(c.req.valid('json').text), 200)
    } catch (e) {
      if (e instanceof CoachError) return c.json({ error: e.message }, 502)
      throw e
    }
  })
  .get('/status', (c) => {
    const { profile, targets } = profileSnapshot()
    const lastReview = db
      .select({ at: aiProposals.createdAt })
      .from(aiProposals)
      .where(and(eq(aiProposals.userId, uid()), eq(aiProposals.origin, 'revisione')))
      .orderBy(desc(aiProposals.id))
      .get()
    return c.json({
      enabled: isCoachEnabled(),
      model: coachConfig().model,
      planModel: coachConfig().planModel,
      hasProfile: !!profile,
      hasTargets: !!targets,
      lastReviewAt: lastReview?.at ?? null,
      busy: coachBusy(),
      proposalsLeftToday: Math.max(0, COACH_LIMITS.proposalsPerDay - proposalsToday()),
    })
  })
  .get('/proposals', (c) => {
    expireStale()
    return c.json(db.select(listFields).from(aiProposals).where(eq(aiProposals.userId, uid())).orderBy(desc(aiProposals.id)).limit(30).all())
  })
  .get('/proposals/:id', zValidator('param', idParam), (c) => {
    expireStale()
    const p = getProposal(c.req.valid('param').id)
    if (!p) return c.json({ error: 'not_found' }, 404)
    // A meal plan comes with its shopping list, so the draft shows the whole picture before approval.
    const shopping = p.kind === 'piano_alimentare' && p.draft ? draftShopping(p.draft as NutritionDraft) : null
    return c.json({ ...p, shopping }, 200)
  })
  .post('/proposals', zValidator('json', z.object({ kind: z.enum(KINDS), request: z.string().trim().max(1000).nullish() })), (c) => {
    if (!isCoachEnabled()) return c.json({ error: 'coach_disabled' }, 503)
    if (!profileSnapshot().targets) return c.json({ error: 'profile_incomplete' }, 400)
    const blocked = proposalBlock()
    if (blocked) return c.json({ error: blocked }, 429)
    const { kind, request } = c.req.valid('json')
    return c.json(startProposal(kind, request || null), 202)
  })
  // The trainer's program, as text read from a PDF on the phone: copied by the coach, checked by the person.
  .post('/import', zValidator('json', z.object({ text: z.string().trim().min(20).max(IMPORT_TEXT_MAX), note: z.string().trim().max(1000).nullish() })), (c) => {
    if (!isCoachEnabled()) return c.json({ error: 'coach_disabled' }, 503)
    const blocked = proposalBlock()
    if (blocked) return c.json({ error: blocked }, 429)
    const { text, note } = c.req.valid('json')
    return c.json(startImport(text, note || null), 202)
  })
  // The nutritionist's meal plan, the same way: copied by the coach, checked by the person.
  .post(
    '/import/plan',
    zValidator('json', z.object({ text: z.string().trim().min(20).max(IMPORT_TEXT_MAX), note: z.string().trim().max(1000).nullish() })),
    (c) => {
      if (!isCoachEnabled()) return c.json({ error: 'coach_disabled' }, 503)
      const blocked = proposalBlock()
      if (blocked) return c.json({ error: blocked }, 429)
      const { text, note } = c.req.valid('json')
      return c.json(startPlanImport(text, note || null), 202)
    },
  )
  // Photos of the trainer's program or the nutritionist's plan (or a scanned PDF's pages) read into text, for the person to check
  // before the import. JPEG/PNG as data: URLs, already shrunk on the phone; not stored.
  .post(
    '/import/read',
    zValidator(
      'json',
      z.object({
        images: z
          .array(
            z
              .string()
              .max(4_000_000)
              .regex(/^data:image\/(jpeg|png|webp);base64,/),
          )
          .min(1)
          .max(IMPORT_IMAGES_MAX),
        kind: z.enum(['program', 'plan']).default('program'),
      }),
    ),
    async (c) => {
      if (!isCoachEnabled()) return c.json({ error: 'coach_disabled' }, 503)
      const limit = takeQuickCall('lettura_scheda')
      if (limit) return c.json({ error: limit }, 429)
      try {
        const { images, kind } = c.req.valid('json')
        return c.json({ text: await readProgramImages(images, kind) }, 200)
      } catch (e) {
        if (e instanceof CoachError) return c.json({ error: e.message }, 502)
        throw e
      }
    },
  )
  // "No, it's not right": an imported draft corrected with what the person says is wrong.
  .post('/proposals/:id/correct', zValidator('param', idParam), zValidator('json', z.object({ message: z.string().trim().min(1).max(1000) })), (c) => {
    if (!isCoachEnabled()) return c.json({ error: 'coach_disabled' }, 503)
    const p = getProposal(c.req.valid('param').id)
    if (!p || p.origin !== 'importazione') return c.json({ error: 'not_found' }, 404)
    if (p.status !== 'bozza') return c.json({ error: 'not_a_draft' }, 409)
    const blocked = proposalBlock()
    if (blocked) return c.json({ error: blocked }, 429)
    const message = c.req.valid('json').message
    return c.json(p.kind === 'piano_alimentare' ? correctPlanImport(p, message) : correctImport(p, message), 202)
  })
  // `target=dietitian`: an imported meal plan also brings the nutritionist's daily kcal as the target.
  .post('/proposals/:id/approve', zValidator('param', idParam), zValidator('query', z.object({ target: z.enum(['dietitian']).optional() })), (c) => {
    const p = getProposal(c.req.valid('param').id)
    if (!p) return c.json({ error: 'not_found' }, 404)
    if (p.status !== 'bozza') return c.json({ error: 'not_a_draft' }, 409)
    return c.json({ appliedId: approve(p, { dietitianTarget: c.req.valid('query').target === 'dietitian' }), kind: p.kind }, 200)
  })
  // A draft that failed (provider error, timeout, unusable reply): ask again, within the limits.
  .post('/proposals/:id/retry', zValidator('param', idParam), (c) => {
    if (!isCoachEnabled()) return c.json({ error: 'coach_disabled' }, 503)
    const p = getProposal(c.req.valid('param').id)
    if (!p) return c.json({ error: 'not_found' }, 404)
    if (p.status !== 'errore') return c.json({ error: 'not_failed' }, 409)
    const blocked = proposalBlock()
    if (blocked) return c.json({ error: blocked }, 429)
    return c.json(retryProposal(p), 202)
  })
  .post('/proposals/:id/discard', zValidator('param', idParam), (c) => {
    const p = getProposal(c.req.valid('param').id)
    if (!p) return c.json({ error: 'not_found' }, 404)
    db.update(aiProposals)
      .set({ status: 'scartata', updatedAt: sql`(unixepoch())` })
      .where(and(eq(aiProposals.userId, uid()), eq(aiProposals.id, p.id)))
      .run()
    return c.json({ ok: true }, 200)
  })

  // --- weekly review: facts computed by the app, then drafts from the coach
  .get('/review', (c) => c.json(reviewFacts()))
  .post('/review', zValidator('json', z.object({ kinds: z.array(z.enum(KINDS)).min(1), request: z.string().trim().max(1000).nullish() })), (c) => {
    if (!isCoachEnabled()) return c.json({ error: 'coach_disabled' }, 503)
    if (!profileSnapshot().targets) return c.json({ error: 'profile_incomplete' }, 400)
    const { kinds, request } = c.req.valid('json')
    const blocked = proposalBlock(new Set(kinds).size)
    if (blocked) return c.json({ error: blocked }, 429)
    const facts = reviewFacts()
    return c.json(
      [...new Set(kinds)].map((k) => startProposal(k, request || null, 'revisione', facts)),
      202,
    )
  })

  // --- chat: separate conversations; the bubble always opens a new one, the old ones are listed to reopen
  .get('/chats', (c) => c.json(listChats()))
  .patch('/chats/:id', zValidator('param', idParam), zValidator('json', z.object({ title: z.string().trim().min(1).max(80) })), (c) => {
    if (!renameChat(c.req.valid('param').id, c.req.valid('json').title)) return c.json({ error: 'not_found' }, 404)
    return c.json({ ok: true })
  })
  .delete('/chats/:id', zValidator('param', idParam), (c) => {
    if (!deleteChat(c.req.valid('param').id)) return c.json({ error: 'not_found' }, 404)
    return c.json({ ok: true })
  })
  // One conversation's messages (`chat`; without it, the most recent conversation).
  .get('/chat', zValidator('query', z.object({ chat: idParam.shape.id.optional() })), (c) => {
    // The chat polls while a draft runs: a dead one turns into an error card here.
    expireStale()
    const { chat } = c.req.valid('query')
    if (chat === undefined) return c.json(listMessages(latestChat()), 200)
    if (!ownChat(chat)) return c.json({ error: 'not_found' }, 404)
    return c.json(listMessages(chat), 200)
  })
  // `chatId`: the conversation it goes in; without it the message starts a new one, whose id is the first event.
  // `programId`: the chat was opened from that program's "Chiedi al coach", to change it.
  .post(
    '/chat',
    zValidator(
      'json',
      z.object({
        message: z.string().trim().min(1).max(2000),
        voice: z.boolean().optional(),
        programId: idParam.shape.id.optional(),
        chatId: idParam.shape.id.optional(),
      }),
    ),
    async (c) => {
      if (!isCoachEnabled()) return c.json({ error: 'coach_disabled' }, 503)
      const { message, voice, programId, chatId } = c.req.valid('json')
      if (chatId !== undefined && !ownChat(chatId)) return c.json({ error: 'not_found' }, 404)
      const limit = takeQuickCall('chat')
      if (limit) return c.json({ error: limit }, 429)
      const id = chatId ?? newChat()
      return replyStream(c, (onDelta) => sendMessage(message, { chatId: id, voice, programId, onDelta }), chatId ? undefined : { event: 'chat', data: { id } })
    },
  )
  // Quick actions from the chat: weekly review (plan + program) or a new plan/program from scratch.
  .post(
    '/chat/action',
    zValidator(
      'json',
      z.object({
        action: z.enum(['revisione', 'piano_alimentare', 'scheda']),
        request: z.string().trim().max(1000).nullish(),
        chatId: idParam.shape.id.optional(),
      }),
    ),
    (c) => {
      if (!isCoachEnabled()) return c.json({ error: 'coach_disabled' }, 503)
      const { action, request, chatId } = c.req.valid('json')
      if (chatId !== undefined && !ownChat(chatId)) return c.json({ error: 'not_found' }, 404)
      if (!profileSnapshot().targets) return c.json({ error: 'profile_incomplete' }, 400)
      const blocked = proposalBlock(action === 'revisione' ? 2 : 1)
      if (blocked) return c.json({ error: blocked }, 429)
      // Without a conversation, a new one (the messages carry its id).
      return c.json(runAction(action, request || null, chatId ?? newChat()), 202)
    },
  )
  // The user's ok on a change the coach offered in the chat: only now the draft starts.
  .post('/chat/:id/accept', zValidator('param', idParam), (c) => {
    if (!isCoachEnabled()) return c.json({ error: 'coach_disabled' }, 503)
    if (!profileSnapshot().targets) return c.json({ error: 'profile_incomplete' }, 400)
    const blocked = proposalBlock()
    if (blocked) return c.json({ error: blocked }, 429)
    const messages = acceptSuggestion(c.req.valid('param').id)
    if (!messages) return c.json({ error: 'not_found' }, 404)
    return c.json(messages, 202)
  })
  // A meal card of the chat is now in the diary (the page logged its checked lines through /diary).
  .post(
    '/chat/:id/meal-logged',
    zValidator('param', idParam),
    zValidator(
      'json',
      z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        slot: z.enum(MEAL_SLOTS),
        items: z
          .array(
            z.object({
              label: z.string().trim().min(1).max(80),
              portion: z.string().trim().max(80),
              kcal: z.number().min(0).max(3000),
              protein: z.number().min(0).max(300),
              carbs: z.number().min(0).max(500),
              fat: z.number().min(0).max(300),
            }),
          )
          .min(1)
          .max(15),
      }),
    ),
    (c) => {
      const messages = mealLogged(c.req.valid('param').id, c.req.valid('json'))
      return messages ? c.json(messages, 200) : c.json({ error: 'not_found' }, 404)
    },
  )
  // The user confirmed a card the coach offered (profile note, weigh-in, activity, report), as they left it.
  .post('/chat/:id/confirm', zValidator('param', idParam), zValidator('json', confirmActions), (c) => {
    const r = confirmChat(c.req.valid('param').id, c.req.valid('json'), deviceLabel(c.req.header('user-agent')))
    if (r === null) return c.json({ error: 'not_found' }, 404)
    if (typeof r === 'string') return c.json({ error: r }, 400)
    return c.json(r, 200)
  })

  // --- the coach during a workout: its own thread per session
  .get('/session/:id', zValidator('param', idParam), (c) => {
    const { id } = c.req.valid('param')
    if (!ownSession(id)) return c.json({ error: 'not_found' }, 404)
    return c.json(listSessionMessages(id), 200)
  })
  .post(
    '/session/:id',
    zValidator('param', idParam),
    zValidator(
      'json',
      z.object({ message: z.string().trim().min(1).max(2000), exerciseId: z.number().int().positive().nullish(), voice: z.boolean().optional() }),
    ),
    (c) => {
      if (!isCoachEnabled()) return c.json({ error: 'coach_disabled' }, 503)
      const { id } = c.req.valid('param')
      if (!ownSession(id)) return c.json({ error: 'not_found' }, 404)
      const limit = takeQuickCall('chat')
      if (limit) return c.json({ error: limit }, 429)
      const { message, exerciseId, voice } = c.req.valid('json')
      return replyStream(c, (onDelta) => sendSessionMessage(id, message, { exerciseId, voice, onDelta }))
    },
  )
  // "Applica" on the swaps the coach offered: today's session only.
  .post('/session/:id/apply/:messageId', zValidator('param', idParam.extend({ messageId: z.coerce.number().int().positive() })), (c) => {
    const { id, messageId } = c.req.valid('param')
    const messages = applySessionSwaps(id, messageId)
    return messages ? c.json(messages, 200) : c.json({ error: 'not_found' }, 404)
  })
