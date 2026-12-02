/*
  Warm-up and cool-down for a session, worked out from the exercises of the day (their movement
  pattern and kind), not written by the coach: every program gets them, with no AI call. All drills
  need no equipment, so they fit any place. Lengths follow the version of the day (corto shorter,
  lungo longer); the warm-up ends with a tip on ramp-up sets for the first lift.
*/

// Every drill, by id: names and instructions are in the dictionaries (training.drills).
export type DrillId =
  | 'marcia'
  | 'camminata'
  | 'squat-lenti'
  | 'squat-pausa'
  | 'affondi-dinamici'
  | 'slanci-gamba'
  | 'good-morning'
  | 'ponte-glutei'
  | 'idrante'
  | 'circonduzioni'
  | 'piegamenti-inclinati'
  | 'slanci-alto'
  | 'ytw'
  | 'cat-cow'
  | 'dead-bug-lento'
  | 'skip'
  | 'calciata'
  | 'punte'
  | 'respiro'
  | 'camminata-lenta'
  | 'quadricipiti'
  | 'femorali'
  | 'figura-4'
  | 'flessori-anca'
  | 'polpacci'
  | 'pettorali'
  | 'bambino'
  | 'spalle'
  | 'tricipiti'
  | 'cobra'

export type Drill = {
  id: DrillId
  // Total seconds; sided drills split them in half per side.
  sec: number
  sided?: boolean
}

// The photos of a drill (as the exercises' media, public/exercises/<media>/0|1): the catalog's where it
// has the same movement, else free-exercise-db's stretches (downloaded by scripts/exercise-images.ts),
// each checked to show the movement described in training.drills. The others (marcia, Y-T-W, cobra…:
// no matching photo there) are shown with their instructions only.
const DRILL_MEDIA: Partial<Record<DrillId, string>> = {
  camminata: 'Walking_Treadmill',
  'camminata-lenta': 'Walking_Treadmill',
  'squat-lenti': 'Bodyweight_Squat',
  'squat-pausa': 'Bodyweight_Squat',
  'affondi-dinamici': 'Bodyweight_Walking_Lunge',
  'good-morning': 'Band_Good_Morning',
  'ponte-glutei': 'ek-0109',
  'piegamenti-inclinati': 'Incline_Push-Up',
  'dead-bug-lento': 'Dead_Bug',
  respiro: 'Walking_Treadmill',
  'slanci-gamba': 'Front_Leg_Raises',
  circonduzioni: 'Arm_Circles',
  'cat-cow': 'Cat_Stretch',
  'flessori-anca': 'Kneeling_Hip_Flexor',
  polpacci: 'Calf_Stretch_Hands_Against_Wall',
  bambino: 'Childs_Pose',
  spalle: 'Shoulder_Stretch',
  tricipiti: 'Triceps_Stretch',
}
export const drillMedia = (id: DrillId) => DRILL_MEDIA[id] ?? null
// All of them, for the phone to keep for a workout with no connection.
export const allDrillMedia = () => [...new Set(Object.values(DRILL_MEDIA))]

// A closing hint under the warm-up: ease into the run, or ramp-up sets of the first lift.
// ramp_planned: the program itself asks for ramp-up sets on that lift (shown on its card).
export type RoutineTip = { code: 'run' } | { code: 'ramp'; exercise: string } | { code: 'ramp_planned'; exercise: string; sets: number }

export type Routine = { drills: Drill[]; sec: number; tip: RoutineTip | null }
export type Routines = { warmup: Routine; cooldown: Routine }

type ExLike = { name: string; kind: string; pattern: string | null }

const d = (id: DrillId, sec: number, sided = false): Drill => ({ id, sec, ...(sided ? { sided } : {}) })

// General: raise heart rate and body temperature.
const PULSE = d('marcia', 120)
const RUN_PULSE = d('camminata', 240)

// Dynamic drills, by movement pattern.
const WARM: Record<string, Drill[]> = {
  squat: [d('squat-lenti', 40), d('squat-pausa', 40)],
  affondo: [d('affondi-dinamici', 40, true), d('slanci-gamba', 40, true)],
  hinge: [d('good-morning', 40), d('ponte-glutei', 30)],
  glutei: [d('ponte-glutei', 30), d('idrante', 40, true)],
  spinta_orizzontale: [d('circonduzioni', 30), d('piegamenti-inclinati', 30)],
  spinta_verticale: [d('circonduzioni', 30), d('slanci-alto', 30)],
  spalle: [d('circonduzioni', 30)],
  tirata_orizzontale: [d('ytw', 40), d('circonduzioni', 30)],
  tirata_verticale: [d('ytw', 40), d('slanci-alto', 30)],
  core: [d('cat-cow', 30), d('dead-bug-lento', 40)],
  condizionamento: [d('skip', 30), d('squat-lenti', 40)],
  polpacci: [d('punte', 30)],
  bicipiti: [d('circonduzioni', 30)],
  tricipiti: [d('circonduzioni', 30)],
}
const RUN_WARM = [d('skip', 30), d('calciata', 30), d('slanci-gamba', 40, true)]

// Static stretches after, by what was trained.
const CALM = d('respiro', 60)
const RUN_CALM = d('camminata-lenta', 180)
const QUAD = d('quadricipiti', 60, true)
const HAMS = d('femorali', 60, true)
const GLUTES = d('figura-4', 60, true)
const HIPS = d('flessori-anca', 60, true)
const CALVES = d('polpacci', 60, true)
const CHEST = d('pettorali', 60, true)
const LATS = d('bambino', 45)
const SHOULDERS = d('spalle', 60, true)
const TRICEPS = d('tricipiti', 60, true)
const COBRA = d('cobra', 30)

const STRETCH: Record<string, Drill[]> = {
  squat: [QUAD, GLUTES],
  affondo: [QUAD, HIPS],
  hinge: [HAMS, GLUTES],
  glutei: [GLUTES, HIPS],
  spinta_orizzontale: [CHEST],
  spinta_verticale: [SHOULDERS, TRICEPS],
  spalle: [SHOULDERS],
  tirata_orizzontale: [LATS],
  tirata_verticale: [LATS],
  bicipiti: [CHEST],
  tricipiti: [TRICEPS],
  core: [COBRA],
  polpacci: [CALVES],
  corsa: [CALVES, QUAD, HAMS, HIPS],
  cardio: [QUAD, CALVES],
  condizionamento: [QUAD, HIPS],
}

// How many specific drills/stretches per version (1 corto, 2 medio, 3 lungo).
const WARM_MAX = { 1: 3, 2: 5, 3: 7 } as const
const STRETCH_MAX = { 1: 3, 2: 4, 3: 6 } as const

function pick(lists: Drill[][], max: number) {
  // Round-robin over the patterns, in the order of the day: the first exercises get theirs first.
  const out: Drill[] = []
  const seen = new Set<string>()
  for (let round = 0; out.length < max && lists.some((l) => l[round]); round++)
    for (const l of lists) {
      const x = l[round]
      if (x && !seen.has(x.id) && out.length < max) {
        seen.add(x.id)
        out.push(x)
      }
    }
  return out
}

const total = (drills: Drill[]) => drills.reduce((s, x) => s + x.sec, 0)

export function routinesFor(day: ExLike[], level: 1 | 2 | 3 = 2): Routines | null {
  if (!day.length) return null
  const patterns = [...new Set(day.map((e) => e.pattern ?? (e.kind === 'cardio' ? 'cardio' : 'core')))]
  const running = day.every((e) => e.kind === 'cardio')

  const warmDrills = running
    ? [RUN_PULSE, ...RUN_WARM.slice(0, level === 1 ? 2 : 3)]
    : [
        PULSE,
        ...pick(
          patterns.map((p) => WARM[p] ?? []),
          WARM_MAX[level],
        ),
      ]
  const firstLift = day.find((e) => e.kind === 'pesi')
  const tip = running ? ({ code: 'run' } as const) : firstLift ? ({ code: 'ramp', exercise: firstLift.name } as const) : null

  const stretches = pick(
    patterns.map((p) => STRETCH[p] ?? []),
    STRETCH_MAX[level],
  )
  const coolDrills = [running ? RUN_CALM : CALM, ...(stretches.length ? stretches : [LATS])]

  return {
    warmup: { drills: warmDrills, sec: total(warmDrills), tip },
    cooldown: { drills: coolDrills, sec: total(coolDrills), tip: null },
  }
}
