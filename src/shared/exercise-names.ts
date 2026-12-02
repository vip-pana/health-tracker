/*
  Recognising an exercise by the words people write: the catalog name, its other names (`aliases`:
  English, gym slang) and the shorthand of a trainer's program ("spinte man. p.30°", "squat mtp",
  "overhead ext. fascia"). Words are reduced to bare tokens: accents, case, numbers and filler words
  go, shorthand is spelled out, and endings are cut so "croci"/"croce" or "manubrio"/"manubri" are one.
  A name matches a text when every one of its tokens is in the text; the longer the name, the surer.
*/

export type Named = { id: number; name: string; aliases?: readonly string[] | null }

// Trainer shorthand and English gym words → the word the catalog's names use.
const SHORTHAND: Record<string, string> = {
  man: 'manubri',
  manub: 'manubri',
  mnb: 'manubri',
  db: 'manubri',
  dumbbell: 'manubri',
  dumbbells: 'manubri',
  bil: 'bilanciere',
  bb: 'bilanciere',
  barbell: 'bilanciere',
  mtp: 'multipower',
  smith: 'multipower',
  p: 'panca',
  bench: 'panca',
  m: 'macchina',
  macc: 'macchina',
  macch: 'macchina',
  machine: 'macchina',
  fascia: 'elastico',
  band: 'elastico',
  bands: 'elastico',
  banda: 'elastico',
  miniband: 'elastico',
  cable: 'cavi',
  cables: 'cavi',
  ext: 'extension',
  kb: 'kettlebell',
  monolaterale: 'singolo',
  unilaterale: 'singolo',
  single: 'singolo',
}

const FILLER = new Set(
  'a ad al alla alle allo ai agli col con da dal dalla dai del della delle dei degli di e ed il in la le lo i gli per su sul sulla sui un una uno the with on of x rec recupero serie rip reps ripetizioni sec min kg max'.split(
    ' ',
  ),
)

// Cut an English plural s, then the final vowels: plural and singular, masculine and feminine become one token.
const stem = (w: string) => {
  const one = w.replace(/([^s])s$/, '$1')
  const cut = one.replace(/[aeiou]+$/, '')
  return cut.length >= 3 ? cut : one
}

/** The tokens of a name or a line of text. An angle between 15° and 75° reads as "inclinata". */
export function nameTokens(text: string): Set<string> {
  const plain = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d+)\s*(?:°|º|gradi\b)/g, (_, deg: string) => (Number(deg) >= 15 && Number(deg) <= 75 ? ' inclinata ' : ' '))
  const out = new Set<string>()
  for (const raw of plain.split(/[^a-z0-9]+/)) {
    if (!raw || /\d/.test(raw) || FILLER.has(raw)) continue
    out.add(stem(SHORTHAND[raw] ?? raw))
  }
  return out
}

const keysOf = (e: Named) => [e.name, ...(e.aliases ?? [])].map(nameTokens).filter((k) => k.size > 0)
const within = (key: Set<string>, text: Set<string>) => [...key].every((t) => text.has(t))

// The longest of the exercise's names found whole in the text, null if none.
const foundKey = (text: Set<string>, e: Named) =>
  keysOf(e)
    .filter((k) => within(k, text))
    .sort((a, b) => b.size - a.size)[0] ?? null

/** How surely the text names this exercise: the tokens of its longest name found whole in the text, 0 if none. */
export function nameScore(text: Set<string>, e: Named) {
  return foundKey(text, e)?.size ?? 0
}

/**
 * The text names `specific` as a variant of `general`: the name of `general` found in it is part of
 * the one of `specific` ("curl concentrato man.": Curl concentrato refines Curl con manubri). Not when
 * the text names two different exercises (a circuit line: "burpees 10, mountain climber 30\"").
 */
export function refines(text: string, specific: Named, general: Named) {
  const tokens = nameTokens(text)
  const a = foundKey(tokens, specific)
  const b = foundKey(tokens, general)
  return !!a && (!b || within(b, a))
}

/**
 * The exercise a line of text names, when one stands out: the one whose name (or other name) found in
 * the text is the longest. Two exercises at the same length = not sure: null.
 */
export function findExercise<T extends Named>(text: string, catalog: readonly T[]): { exercise: T; score: number } | null {
  const tokens = nameTokens(text)
  let best: { exercise: T; score: number } | null = null
  let tie = false
  for (const e of catalog) {
    const score = nameScore(tokens, e)
    if (!score) continue
    if (!best || score > best.score) {
      best = { exercise: e, score }
      tie = false
    } else if (score === best.score) tie = true
  }
  return tie ? null : best
}

/**
 * The catalog exercise a newly invented name stands for: one of its names holds every word of the new
 * name, and nothing beyond what the line says ("Glute bridge" = Ponte glutei, while "Curl concentrato"
 * is not Curl con manubri). Null when none, or more than one.
 */
export function sameExercise<T extends Named>(name: string, line: string, catalog: readonly T[]): T | null {
  const want = nameTokens(name)
  if (!want.size) return null
  const allowed = new Set([...want, ...nameTokens(line)])
  const found = catalog.filter((e) => keysOf(e).some((k) => within(want, k) && within(k, allowed)))
  return found.length === 1 ? found[0]! : null
}

/** The search of the exercise lists: every word typed starts a word of the name or of another name. */
export function searchExercise(term: string, e: Named) {
  const words = term
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
  if (!words.length) return true
  const names = [e.name, ...(e.aliases ?? [])].map((n) =>
    n
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, ''),
  )
  return names.some((n) => {
    const parts = n.split(/[^a-z0-9]+/)
    return words.every((w) => parts.some((p) => p.startsWith(w))) || n.includes(term.trim().toLowerCase())
  })
}
