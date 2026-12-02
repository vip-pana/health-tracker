import { IMPORT_TEXT_MAX } from '../../shared/training'
import { CoachError, chat, coachConfig } from './llm'
import { coachText } from './texts'

/*
  Photos or screenshots of a trainer's program or a nutritionist's meal plan (or the pages of a scanned
  PDF, drawn on the phone) turned into plain text, which the person checks before the coach copies it
  (coach/import.ts, coach/plan-import.ts): from there an
  import is the same whatever it started from. The quick model reads them (COACH_MODEL: it must accept
  images); the images are not stored, only the text that comes out goes on, with the draft.
*/

const SYSTEM = (what: string) => `You read photos or screenshots of ${what} and write out its text, nothing else.
- Plain text, the pages in the order given. Headings on their own line; a table as one line per row with the cells separated by " | ", the header row included.
- Copy exactly as written: same language, same words, numbers and symbols (8-6-6-4, 10/10, 90", 2'30", 80 g, q.b.). Do not translate, correct, complete or explain; the author's words stay theirs ("superserie" stays "superserie", never "superset").
- A cell you cannot read: [?].
- If the images show no ${what}, reply exactly: NONE`

// What the photos should show, for the prompt; and the error when they don't.
const KINDS = {
  program: {
    what: 'a training program written by a personal trainer',
    ask: 'Write out this training program.',
    none: () => coachText().errors.noProgramInImages,
  },
  plan: { what: 'a meal plan written by a nutritionist or dietitian', ask: 'Write out this meal plan.', none: () => coachText().errors.noPlanInImages },
}

// The reply, or an error the page shows (nothing readable, or not a program).
export async function readProgramImages(images: string[], kind: keyof typeof KINDS = 'program', opts: { fetchFn?: typeof fetch } = {}) {
  const k = KINDS[kind]
  const reply = await chat(
    [
      { role: 'system', content: SYSTEM(k.what) },
      {
        role: 'user',
        content: [{ type: 'text', text: k.ask }, ...images.map((url) => ({ type: 'image_url' as const, image_url: { url } }))],
      },
    ],
    { model: coachConfig().model, thinking: false, maxTokens: 6000, timeoutMs: 120_000, fetchFn: opts.fetchFn },
  )
  const text = reply
    .replace(/^```\w*\n?|```$/g, '')
    .trim()
    .slice(0, IMPORT_TEXT_MAX)
  if (!text || text === 'NONE') throw new CoachError(k.none())
  return text
}
