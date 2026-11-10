import { sql } from 'drizzle-orm'
import { db } from './db/client'
import { exercises } from './db/schema'

// `notes`: how to do it, in two or three short sentences; shown in place of the photos when there are none.
type Seed = {
  name: string
  pattern: string
  kind: 'pesi' | 'corpo_libero' | 'cardio'
  compound?: boolean
  timed?: boolean
  sided?: boolean
  media?: string
  notes?: string
  muscles: string[]
  equipment?: string[]
  // Incline bench: starting angle in degrees; the user's own setting wins once saved.
  benchAngle?: number
}

// Starting catalog. `media` = folder of the two images (start/end position) in public/exercises/:
// `ek-NNNN` = Everkinetic line drawings (github.com/everkinetic/data, CC BY-SA 4.0, preferred when they
// match the exercise), otherwise photos from free-exercise-db (github.com/yuhonas/free-exercise-db,
// public domain). See scripts/exercise-images.ts.
// Equipment names match the profile's list so the coach can filter by what is available.
const SEED: Seed[] = [
  // Weights
  {
    name: 'Squat con bilanciere',
    media: 'ek-0122',
    pattern: 'squat',
    kind: 'pesi',
    compound: true,
    muscles: ['quadricipiti', 'glutei', 'core'],
    equipment: ['bilanciere', 'rack'],
  },
  {
    name: 'Stacco da terra',
    media: 'ek-0099',
    pattern: 'hinge',
    kind: 'pesi',
    compound: true,
    muscles: ['femorali', 'glutei', 'dorso'],
    equipment: ['bilanciere'],
  },
  {
    name: 'Stacco rumeno',
    media: 'Romanian_Deadlift',
    pattern: 'hinge',
    kind: 'pesi',
    compound: true,
    muscles: ['femorali', 'glutei'],
    equipment: ['bilanciere'],
  },
  {
    name: 'Panca piana con bilanciere',
    media: 'ek-0042',
    pattern: 'spinta_orizzontale',
    kind: 'pesi',
    compound: true,
    muscles: ['petto', 'tricipiti', 'spalle'],
    equipment: ['bilanciere', 'panca'],
  },
  {
    name: 'Military press',
    media: 'Standing_Military_Press',
    pattern: 'spinta_verticale',
    kind: 'pesi',
    compound: true,
    muscles: ['spalle', 'tricipiti'],
    equipment: ['bilanciere'],
  },
  {
    name: 'Rematore con bilanciere',
    media: 'Bent_Over_Barbell_Row',
    pattern: 'tirata_orizzontale',
    kind: 'pesi',
    compound: true,
    muscles: ['dorso', 'bicipiti'],
    equipment: ['bilanciere'],
  },
  {
    name: 'Hip thrust',
    media: 'Barbell_Hip_Thrust',
    pattern: 'glutei',
    kind: 'pesi',
    compound: true,
    muscles: ['glutei', 'femorali'],
    equipment: ['bilanciere', 'panca'],
  },
  { name: 'Goblet squat', media: 'Goblet_Squat', pattern: 'squat', kind: 'pesi', compound: true, muscles: ['quadricipiti', 'glutei'], equipment: ['manubri'] },
  {
    name: 'Affondi con manubri',
    sided: true,
    media: 'ek-0115',
    pattern: 'affondo',
    kind: 'pesi',
    compound: true,
    muscles: ['quadricipiti', 'glutei'],
    equipment: ['manubri'],
  },
  {
    name: 'Stacco rumeno con manubri',
    media: 'Stiff-Legged_Dumbbell_Deadlift',
    pattern: 'hinge',
    kind: 'pesi',
    compound: true,
    muscles: ['femorali', 'glutei'],
    equipment: ['manubri'],
  },
  {
    name: 'Panca con manubri',
    media: 'ek-0055',
    pattern: 'spinta_orizzontale',
    kind: 'pesi',
    compound: true,
    muscles: ['petto', 'tricipiti'],
    equipment: ['manubri', 'panca'],
  },
  {
    name: 'Panca inclinata con manubri',
    media: 'ek-0061',
    pattern: 'spinta_orizzontale',
    kind: 'pesi',
    compound: true,
    muscles: ['petto', 'spalle'],
    equipment: ['manubri', 'panca'],
    benchAngle: 30,
  },
  {
    name: 'Lento avanti con manubri',
    media: 'Dumbbell_Shoulder_Press',
    pattern: 'spinta_verticale',
    kind: 'pesi',
    compound: true,
    muscles: ['spalle', 'tricipiti'],
    equipment: ['manubri'],
  },
  {
    name: 'Rematore con manubrio',
    sided: true,
    media: 'One-Arm_Dumbbell_Row',
    pattern: 'tirata_orizzontale',
    kind: 'pesi',
    compound: true,
    muscles: ['dorso', 'bicipiti'],
    equipment: ['manubri', 'panca'],
  },
  { name: 'Alzate laterali', media: 'ek-0018', pattern: 'spalle', kind: 'pesi', muscles: ['spalle'], equipment: ['manubri'] },
  { name: 'Curl con manubri', media: 'ek-0224', pattern: 'bicipiti', kind: 'pesi', muscles: ['bicipiti'], equipment: ['manubri'] },
  { name: 'French press', media: 'ek-0183', pattern: 'tricipiti', kind: 'pesi', muscles: ['tricipiti'], equipment: ['manubri', 'panca'] },
  {
    name: 'Kettlebell swing',
    media: 'One-Arm_Kettlebell_Swings',
    pattern: 'hinge',
    kind: 'pesi',
    compound: true,
    muscles: ['glutei', 'femorali', 'core'],
    equipment: ['kettlebell'],
  },
  {
    name: 'Lat machine',
    media: 'Wide-Grip_Lat_Pulldown',
    pattern: 'tirata_verticale',
    kind: 'pesi',
    compound: true,
    muscles: ['dorso', 'bicipiti'],
    equipment: ['cavi e macchine'],
  },
  {
    name: 'Pulley basso',
    media: 'ek-0025',
    pattern: 'tirata_orizzontale',
    kind: 'pesi',
    compound: true,
    muscles: ['dorso', 'bicipiti'],
    equipment: ['cavi e macchine'],
  },
  { name: 'Leg press', media: 'ek-0127', pattern: 'squat', kind: 'pesi', compound: true, muscles: ['quadricipiti', 'glutei'], equipment: ['cavi e macchine'] },
  { name: 'Leg curl', media: 'ek-0117', pattern: 'hinge', kind: 'pesi', muscles: ['femorali'], equipment: ['cavi e macchine'] },
  { name: 'Leg extension', media: 'ek-0142', pattern: 'squat', kind: 'pesi', muscles: ['quadricipiti'], equipment: ['cavi e macchine'] },
  { name: 'Croci ai cavi', media: 'ek-0048', pattern: 'spinta_orizzontale', kind: 'pesi', muscles: ['petto'], equipment: ['cavi e macchine'] },
  { name: 'Pushdown ai cavi', media: 'ek-0205', pattern: 'tricipiti', kind: 'pesi', muscles: ['tricipiti'], equipment: ['cavi e macchine'] },
  { name: 'Face pull', media: 'Face_Pull', pattern: 'tirata_orizzontale', kind: 'pesi', muscles: ['spalle', 'dorso'], equipment: ['cavi e macchine'] },
  { name: 'Calf raise', media: 'ek-0282', pattern: 'polpacci', kind: 'pesi', muscles: ['polpacci'], equipment: ['manubri'] },
  // Bodyweight
  { name: 'Piegamenti', media: 'ek-0077', pattern: 'spinta_orizzontale', kind: 'corpo_libero', compound: true, muscles: ['petto', 'tricipiti', 'spalle'] },
  {
    name: 'Piegamenti inclinati',
    media: 'Incline_Push-Up',
    pattern: 'spinta_orizzontale',
    kind: 'corpo_libero',
    compound: true,
    muscles: ['petto', 'tricipiti'],
  },
  {
    name: 'Piegamenti a braccia larghe',
    media: 'Push-Up_Wide',
    pattern: 'spinta_orizzontale',
    kind: 'corpo_libero',
    compound: true,
    muscles: ['petto', 'spalle'],
    notes: 'Mani più larghe delle spalle, gomiti aperti a circa 45°. Scendi col petto vicino al pavimento, corpo dritto dalla testa ai talloni.',
  },
  {
    name: 'Piegamenti a diamante',
    media: 'Push-Ups_-_Close_Triceps_Position',
    pattern: 'spinta_orizzontale',
    kind: 'corpo_libero',
    compound: true,
    muscles: ['tricipiti', 'petto'],
    notes: 'Mani vicine sotto il petto, pollici e indici che formano un rombo. Gomiti stretti lungo i fianchi: lavorano soprattutto i tricipiti.',
  },
  {
    name: 'Piegamenti con piedi rialzati',
    media: 'Push-Ups_With_Feet_Elevated',
    pattern: 'spinta_orizzontale',
    kind: 'corpo_libero',
    compound: true,
    muscles: ['petto', 'spalle', 'tricipiti'],
    notes: 'Piedi su una sedia o un gradino, mani a terra larghezza spalle. Più alti sono i piedi, più lavorano le spalle.',
  },
  {
    name: 'Trazioni',
    media: 'ek-0087',
    pattern: 'tirata_verticale',
    kind: 'corpo_libero',
    compound: true,
    muscles: ['dorso', 'bicipiti'],
    equipment: ['sbarra trazioni'],
  },
  {
    name: 'Trazioni assistite con elastico',
    media: 'Band_Assisted_Pull-Up',
    pattern: 'tirata_verticale',
    kind: 'corpo_libero',
    compound: true,
    muscles: ['dorso', 'bicipiti'],
    equipment: ['sbarra trazioni', 'elastici'],
  },
  {
    name: 'Rematore inverso',
    media: 'ek-0086',
    pattern: 'tirata_orizzontale',
    kind: 'corpo_libero',
    compound: true,
    muscles: ['dorso', 'bicipiti'],
    equipment: ['sbarra trazioni'],
  },
  { name: 'Dip alla sedia', media: 'ek-0162', pattern: 'tricipiti', kind: 'corpo_libero', muscles: ['tricipiti', 'petto'] },
  { name: 'Squat a corpo libero', media: 'Bodyweight_Squat', pattern: 'squat', kind: 'corpo_libero', compound: true, muscles: ['quadricipiti', 'glutei'] },
  {
    name: 'Affondi',
    sided: true,
    media: 'Bodyweight_Walking_Lunge',
    pattern: 'affondo',
    kind: 'corpo_libero',
    compound: true,
    muscles: ['quadricipiti', 'glutei'],
  },
  {
    name: 'Squat bulgaro',
    sided: true,
    media: 'Split_Squat_with_Dumbbells',
    pattern: 'affondo',
    kind: 'corpo_libero',
    compound: true,
    muscles: ['quadricipiti', 'glutei'],
  },
  { name: 'Ponte glutei', media: 'ek-0109', pattern: 'glutei', kind: 'corpo_libero', muscles: ['glutei', 'femorali'] },
  { name: 'Plank', media: 'Plank', pattern: 'core', kind: 'corpo_libero', timed: true, muscles: ['core'] },
  { name: 'Plank laterale', sided: true, media: 'ek-0113', pattern: 'core', kind: 'corpo_libero', timed: true, muscles: ['core'] },
  {
    name: 'Hollow hold',
    pattern: 'core',
    kind: 'corpo_libero',
    timed: true,
    muscles: ['core'],
    notes: 'Sdraiato sulla schiena, zona lombare premuta a terra. Solleva spalle e gambe tese di pochi centimetri, braccia oltre la testa, e tieni.',
  },
  { name: 'Dead bug', media: 'Dead_Bug', pattern: 'core', kind: 'corpo_libero', muscles: ['core'] },
  { name: 'Mountain climber', media: 'Mountain_Climbers', pattern: 'core', kind: 'corpo_libero', muscles: ['core', 'spalle'] },
  {
    name: 'Burpees',
    pattern: 'condizionamento',
    kind: 'corpo_libero',
    compound: true,
    muscles: ['quadricipiti', 'petto', 'core'],
    notes: 'Accosciati, mani a terra, salta indietro in posizione di piegamento, fai un piegamento, riporta i piedi alle mani e salta in alto.',
  },
  { name: 'Rematore con elastico', pattern: 'tirata_orizzontale', kind: 'corpo_libero', muscles: ['dorso', 'bicipiti'], equipment: ['elastici'] },
  {
    name: 'Pike push-up',
    pattern: 'spinta_verticale',
    kind: 'corpo_libero',
    compound: true,
    muscles: ['spalle', 'tricipiti'],
    notes:
      'Parti da piegamento e alza il bacino formando una V rovesciata, mani a terra larghezza spalle. Piega i gomiti portando la testa verso il pavimento davanti alle mani, poi spingi su.',
  },
  { name: 'Lat pulldown con elastico', pattern: 'tirata_verticale', kind: 'corpo_libero', muscles: ['dorso', 'bicipiti'], equipment: ['elastici'] },
  {
    name: 'Alzate laterali con elastico',
    media: 'Lateral_Raise_-_With_Bands',
    pattern: 'spalle',
    kind: 'corpo_libero',
    muscles: ['spalle'],
    equipment: ['elastici'],
  },
  { name: 'Curl con elastico', media: 'ek-0261', pattern: 'bicipiti', kind: 'corpo_libero', muscles: ['bicipiti'], equipment: ['elastici'] },
  { name: 'Calf raise a corpo libero', pattern: 'polpacci', kind: 'corpo_libero', muscles: ['polpacci'] },
  { name: 'Hip thrust monopodalico', sided: true, media: 'Single_Leg_Glute_Bridge', pattern: 'glutei', kind: 'corpo_libero', muscles: ['glutei', 'femorali'] },
  {
    name: 'Stacco rumeno monopodalico',
    sided: true,
    media: 'Kettlebell_One-Legged_Deadlift',
    pattern: 'hinge',
    kind: 'corpo_libero',
    compound: true,
    muscles: ['femorali', 'glutei'],
  },
  {
    name: 'Good morning con elastico',
    media: 'Band_Good_Morning',
    pattern: 'hinge',
    kind: 'corpo_libero',
    muscles: ['femorali', 'glutei'],
    equipment: ['elastici'],
  },
  // Cardio
  { name: 'Corsa — fondo lento', pattern: 'corsa', kind: 'cardio', muscles: ['quadricipiti', 'polpacci'] },
  { name: 'Corsa — ripetute', pattern: 'corsa', kind: 'cardio', muscles: ['quadricipiti', 'polpacci'] },
  { name: 'Corsa — lungo', pattern: 'corsa', kind: 'cardio', muscles: ['quadricipiti', 'polpacci'] },
  { name: 'Camminata veloce', media: 'Walking_Treadmill', pattern: 'cardio', kind: 'cardio', muscles: ['polpacci'] },
  { name: 'Tapis roulant', media: 'Running_Treadmill', pattern: 'corsa', kind: 'cardio', muscles: ['quadricipiti', 'polpacci'], equipment: ['tapis roulant'] },
  { name: 'Cyclette', media: 'Bicycling_Stationary', pattern: 'cardio', kind: 'cardio', muscles: ['quadricipiti'], equipment: ['cyclette'] },
  { name: 'Salto della corda', media: 'Rope_Jumping', pattern: 'condizionamento', kind: 'cardio', muscles: ['polpacci'], equipment: ['corda'] },
]

// Insert missing seed exercises (by name) and keep pattern and required equipment of existing ones current.
// Safe to run at every boot; user-made exercises are never touched.
export function seedExercises(userId = 1) {
  for (const e of SEED)
    db.insert(exercises)
      .values({ userId, equipment: [], compound: false, ...e })
      .onConflictDoUpdate({
        target: [exercises.userId, exercises.name],
        set: {
          pattern: e.pattern,
          equipment: e.equipment ?? [],
          timed: e.timed ?? false,
          sided: e.sided ?? false,
          media: e.media ?? null,
          ...(e.notes && { notes: e.notes }),
          ...(e.benchAngle && { benchAngle: sql`coalesce(${exercises.benchAngle}, ${e.benchAngle})` }),
        },
      })
      .run()
}
