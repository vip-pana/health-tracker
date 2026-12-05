// Video analysis of a set (SPEC "Analisi video della serie"): the movements it knows, how a catalog
// exercise maps to one, and the shape of the result the GPU worker sends back (worker/pose/).

/** The movements the analysis knows (the pilot: four bodyweight exercises). */
export const VIDEO_MOVES = ['squat', 'affondo_indietro', 'glute_bridge', 'flessioni'] as const
export type VideoMove = (typeof VIDEO_MOVES)[number]

// Lowercase, no accents, single spaces: "Affondi  indietro" and "affondi indiètro" match alike.
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

// Order matters: the first match wins ("squat bulgaro" is a split squat, not a squat).
const PATTERNS: [RegExp, VideoMove | null][] = [
  [/\b(bulgar|split|pistol|jump|salto|hack|pike)/, null],
  [/\baffond\w* (indietro|posterior)|\breverse lunge/, 'affondo_indietro'],
  [/\bglute bridge|\bponte (glute|per i glutei)|\bponte$/, 'glute_bridge'],
  [/\bflession|\bpiegament|\bpush ?-?ups?\b/, 'flessioni'],
  [/\bsquat\b/, 'squat'],
]

/** The movement an exercise is, by its name, or null when the analysis does not know it. */
export function videoMove(exerciseName: string): VideoMove | null {
  const n = norm(exerciseName)
  for (const [re, move] of PATTERNS) if (re.test(n)) return move
  return null
}

/** Where the camera stands for each movement: the side view shows depth and the line of the body. */
export const VIDEO_VIEW: Record<VideoMove, 'lato' | 'fronte_o_lato'> = {
  squat: 'fronte_o_lato',
  affondo_indietro: 'lato',
  glute_bridge: 'lato',
  flessioni: 'lato',
}

/**
 * What the worker can say about one rep, as codes (the page words them). A code is said only when the
 * view lets the worker see it: depth needs the side, knees caving in need the front.
 */
export const VIDEO_NOTES = [
  'poco_profondo', // the bottom is not reached (hip above the knee, chest far from the floor)
  'busto_inclinato', // trunk leaning forward much more than the movement needs
  'discesa_veloce', // the way down is quicker than the way up
  'ginocchia_dentro', // knees caving in (front view)
  'bacino_cede', // hips sag (plank of the push-up)
  'bacino_basso', // bridge: hips not fully extended at the top
  'estensione_incompleta', // not back to the start at the top
  'asimmetria', // one side moves differently from the other
] as const
export type VideoNote = (typeof VIDEO_NOTES)[number]

export type VideoRep = {
  // 1-based, in the order they were done
  n: number
  startS: number
  bottomS: number
  endS: number
  downS: number
  upS: number
  // Angles in degrees and ratios, named by the worker (kneeMinDeg, hipMinDeg, trunkMaxDeg, depthRatio…).
  metrics: Record<string, number>
  notes: VideoNote[]
}

export type VideoResult = {
  reps: VideoRep[]
  // Where the camera was: the worker's guess from the body's proportions in the image.
  view: 'lato' | 'fronte' | 'obliqua' | null
  fps: number
  frames: number
  // Frames where the body was not seen well enough to measure (too dark, out of the picture).
  lowConfidenceFrames: number
  // The pose model and the worker's version, to compare results across versions.
  model: string
}

/** The user's answer to one observation of the worker: is it right? */
export const VIDEO_VERDICTS = ['giusta', 'sbagliata'] as const
export type VideoVerdict = (typeof VIDEO_VERDICTS)[number]
