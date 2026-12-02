import { and, eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { aiProposals } from '../db/schema'
import { uid } from '../auth/user'
import { CoachError, chat, coachConfig, extractJson, type ChatMessage } from './llm'
import { COACH_LIMITS } from './limits'
import { coachText, type Problem } from './texts'

/*
  How every draft is made, whatever it is (meal plan, program, a trainer's program copied from a PDF):
  ask, check the reply, and on problems ask again with the list. Each kind brings only its own check.
*/

const MAX_RETRIES = 2

/** What a kind's check makes of a reply: the draft, and what is wrong with it (empty = good). */
export type Checked<D> = { draft: D; explanation: string; warnings: string[]; problems: Problem[] }

export type Generated<D> = { draft: D; explanation: string; warnings: string[]; reply: string; attempts: number }

type AskOptions = { model?: string; fetchFn?: typeof fetch; thinking?: boolean; maxTokens?: number; timeoutMs?: number }

// At most MAX_RETRIES corrections. All attempts share one deadline: when a correction runs out of time,
// the last usable draft is kept with its problems as warnings; with no usable draft the generation fails.
// `check` may throw (a reply that is not the JSON asked for): that goes back to the model too.
export async function askForDraft<D>(messages: ChatMessage[], check: (raw: unknown) => Checked<D>, opts: AskOptions = {}): Promise<Generated<D>> {
  const deadline = Date.now() + (opts.timeoutMs ?? COACH_LIMITS.generationSeconds * 1000)
  const convo = [...messages]
  let last: Omit<Checked<D>, 'problems'> | null = null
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
    try {
      reply = await chat(convo, {
        model: opts.model ?? coachConfig().planModel,
        fetchFn: opts.fetchFn,
        thinking: opts.thinking,
        maxTokens: opts.maxTokens,
        timeoutMs: left,
      })
    } catch (e) {
      // A correction that fails or times out still leaves the previous draft.
      if (last) return keepLast(attempt)
      throw e
    }
    let problems: Problem[]
    try {
      const { problems: found, ...usable } = check(extractJson(reply))
      last = usable
      problems = found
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
      {
        role: 'user',
        content: `Fix these problems and reply with the full corrected JSON:\n- ${problems.map((p) => p.fix).join('\n- ')}\nThe person never sees this exchange: write every text for them as before, never about these fixes, ids or field names.`,
      },
    )
  }
  throw new CoachError('unreachable')
}

type NewProposal = Omit<typeof aiProposals.$inferInsert, 'userId' | 'model' | 'status'>

// The proposal row now, the draft in the background: the client polls the row.
export function startInBackground(values: NewProposal, generate: () => Promise<Generated<unknown>>) {
  const row = db
    .insert(aiProposals)
    .values({ ...values, userId: uid(), model: coachConfig().planModel })
    .returning()
    .get()
  void generate()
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
