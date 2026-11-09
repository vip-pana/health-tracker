import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { Button, Chips, Field, Input, Segmented, TextArea } from '@/web/components/ui'
import { IconDumbbell, IconMeal, IconSparkle } from '@/web/components/icons'
import { ACTIVITY, ACTIVITY_LEVELS, DEFAULT_RATE, GOALS, GOAL_LABELS, plausibleBirthDate, type ActivityLevel, type Goal } from '@/shared/energy'
import { todayISO, useSaveWeight } from '@/web/lib/diary'
import { parseDecimal } from '@/web/lib/num'
import { useRequestProposal } from '@/web/lib/coach'
import { EquipmentByPlaceInput } from '@/web/components/EquipmentByPlace'
import {
  EXPERIENCE_LABELS,
  ONBOARDING_SKIPPED,
  PLACES,
  rangeIssue,
  useProfile,
  useSaveProfile,
  type EquipmentByPlace,
  type ProfileInput,
  type ProfileSnapshot,
} from '@/web/lib/profile'
import { levelMinutes } from '@/shared/training'

export const Route = createFileRoute('/benvenuto')({ component: Onboarding })

const GOAL_HINTS: Record<Goal, string> = {
  dimagrire: 'Perdere grasso con un deficit calorico moderato.',
  mantenere: 'Restare al peso attuale, migliorando forma e abitudini.',
  massa: 'Aumentare muscoli con un piccolo surplus.',
  ricomposizione: 'Meno grasso e più muscolo restando circa allo stesso peso.',
}

type State = {
  sex: 'm' | 'f'
  birthDate: string
  heightCm: string
  weightKg: string
  goal: Goal
  rateKgPerWeek: string
  targetWeightKg: string
  activityLevel: ActivityLevel
  excludedFoods: string
  foodPreferences: string
  experience: ProfileInput['experience']
  trainingDaysPerWeek: string
  sessionMinutes: string
  trainingPlaces: string[]
  equipmentByPlace: EquipmentByPlace
  nutritionNotes: string
  injuries: string
  trainingNotes: string
}

// One screen per step, no vertical scrolling: long topics are split across steps.
const STEPS = [
  { id: 'welcome', label: 'Benvenuto' },
  { id: 'me', label: 'Chi sei' },
  { id: 'goal', label: 'Obiettivo' },
  { id: 'food', label: 'Alimentazione' },
  { id: 'training', label: 'Allenamento' },
  { id: 'why', label: 'Il tuo obiettivo' },
  { id: 'done', label: 'Il tuo piano' },
] as const
type StepId = (typeof STEPS)[number]['id']
const QUESTIONS = STEPS.length - 2

function Onboarding() {
  const { data } = useProfile()
  if (!data) return null
  return <Wizard snap={data} />
}

function Wizard({ snap }: { snap: ProfileSnapshot }) {
  const navigate = useNavigate()
  const p = snap.profile
  const [step, setStep] = useState(0)
  const [s, setS] = useState<State>({
    sex: p?.sex ?? 'm',
    birthDate: p?.birthDate ?? '',
    heightCm: p ? String(p.heightCm) : '',
    weightKg: snap.weight ? String(snap.weight.weightKg) : '',
    goal: p?.goal ?? 'dimagrire',
    rateKgPerWeek: p?.rateKgPerWeek != null ? String(p.rateKgPerWeek) : '',
    targetWeightKg: p?.targetWeightKg != null ? String(p.targetWeightKg) : '',
    activityLevel: p?.activityLevel ?? 'sedentario',
    excludedFoods: p?.excludedFoods ?? '',
    foodPreferences: p?.foodPreferences ?? '',
    experience: p?.experience ?? 'principiante',
    trainingDaysPerWeek: String(p?.trainingDaysPerWeek ?? 3),
    sessionMinutes: String(p?.sessionMinutes ?? 60),
    trainingPlaces: p?.trainingPlaces ?? [],
    equipmentByPlace: p?.equipmentByPlace ?? {},
    nutritionNotes: p?.nutritionNotes ?? '',
    injuries: p?.injuries ?? '',
    trainingNotes: p?.trainingNotes ?? '',
  })
  const set = <K extends keyof State>(k: K, v: State[K]) => setS((prev) => ({ ...prev, [k]: v }))
  const text = (k: 'birthDate' | 'heightCm' | 'weightKg' | 'rateKgPerWeek' | 'targetWeightKg' | 'trainingDaysPerWeek' | 'sessionMinutes') => ({
    value: s[k],
    onChange: (e: { target: { value: string } }) => set(k, e.target.value),
  })
  const area = (k: 'excludedFoods' | 'foodPreferences' | 'nutritionNotes' | 'injuries' | 'trainingNotes') => ({
    value: s[k],
    onChange: (e: { target: { value: string } }) => set(k, e.target.value),
  })

  const saveWeight = useSaveWeight(todayISO())
  const saveProfile = useSaveProfile()
  const [result, setResult] = useState<ProfileSnapshot | null>(null)
  const saving = saveWeight.isPending || saveProfile.isPending
  const error = saveWeight.error?.message ?? saveProfile.error?.message

  const id: StepId = STEPS[step]!.id
  const hasRate = s.goal === 'dimagrire' || s.goal === 'massa'
  // Numbers out of the server's ranges, checked on the step that asks for them (not at the final save).
  const issues = (
    id === 'me'
      ? [rangeIssue('heightCm', s.heightCm), rangeIssue('weightKg', s.weightKg)]
      : id === 'goal'
        ? [hasRate ? rangeIssue('rateKgPerWeek', s.rateKgPerWeek) : null, rangeIssue('targetWeightKg', s.targetWeightKg)]
        : id === 'training'
          ? [rangeIssue('trainingDaysPerWeek', s.trainingDaysPerWeek), rangeIssue('sessionMinutes', s.sessionMinutes)]
          : []
  ).filter((x) => x != null)
  // Required answers per step; the button stays disabled until they are there and in range.
  const valid =
    issues.length === 0 &&
    (id === 'me'
      ? plausibleBirthDate(s.birthDate, todayISO()) && !!parseDecimal(s.heightCm) && !!parseDecimal(s.weightKg)
      : id === 'training'
        ? !!parseDecimal(s.sessionMinutes) && parseDecimal(s.trainingDaysPerWeek) != null && s.trainingPlaces.length > 0
        : true)
  const last = STEPS.length - 1

  // Weight first: the profile response then already carries the computed targets.
  const finish = () => {
    const weightKg = parseDecimal(s.weightKg)!
    const input: ProfileInput = {
      sex: s.sex,
      birthDate: s.birthDate,
      heightCm: parseDecimal(s.heightCm)!,
      activityLevel: s.activityLevel,
      goal: s.goal,
      // Hidden for the other goals: a value typed before switching goal is not sent.
      rateKgPerWeek: hasRate ? parseDecimal(s.rateKgPerWeek) : null,
      targetWeightKg: parseDecimal(s.targetWeightKg),
      excludedFoods: s.excludedFoods || null,
      foodPreferences: s.foodPreferences || null,
      nutritionNotes: s.nutritionNotes || null,
      experience: s.experience,
      trainingDaysPerWeek: Math.round(parseDecimal(s.trainingDaysPerWeek) ?? 3),
      sessionMinutes: Math.round(parseDecimal(s.sessionMinutes) ?? 60),
      trainingPlaces: s.trainingPlaces as ProfileInput['trainingPlaces'],
      equipmentByPlace: s.equipmentByPlace,
      injuries: s.injuries || null,
      trainingNotes: s.trainingNotes || null,
    }
    const same = snap.weight?.weightKg === weightKg
    const saveAll = () => saveProfile.mutate(input, { onSuccess: (r) => (setResult(r), setStep(last)) })
    if (same) saveAll()
    else saveWeight.mutate({ weightKg }, { onSuccess: saveAll })
  }

  const skip = () => {
    try {
      localStorage.setItem(ONBOARDING_SKIPPED, '1')
    } catch {
      // Not remembered: it will be offered again next time, which is harmless.
    }
    navigate({ to: '/progressi' })
  }

  const isGym = s.trainingPlaces.includes('palestra')

  return (
    <div className="fixed inset-0 z-40 bg-white">
      <div className="mx-auto flex h-dvh max-w-xl flex-col pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3 px-4">
          <div className="flex flex-1 gap-1">
            {STEPS.map((_, i) => (
              <span key={i} className={i <= step ? 'h-1 flex-1 rounded-full bg-accent-600' : 'h-1 flex-1 rounded-full bg-neutral-200'} />
            ))}
          </div>
          {id !== 'done' && (
            <button type="button" className="text-sm text-neutral-400" onClick={skip}>
              Salta
            </button>
          )}
        </div>
        <p className="mt-3 px-4 text-xs font-semibold tracking-wide text-accent-700 uppercase">
          {id !== 'welcome' && id !== 'done' ? `Passo ${step} di ${QUESTIONS} · ` : ''}
          {STEPS[step]!.label}
        </p>

        {/* Steps are sized to fit a phone screen; scrolling here is only a fallback for tiny screens. */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 [@media(max-height:700px)]:space-y-3 [@media(max-height:700px)]:py-3">
          {id === 'welcome' && (
            <>
              <h1 className="text-[2.75rem] [@media(max-height:700px)]:text-4xl">Ciao! Prepariamo l'app per te.</h1>
              <p className="text-neutral-600 [@media(max-height:700px)]:text-sm">
                Qualche domanda (2 minuti): l'app calcola i tuoi target e il coach costruisce piano e scheda.
              </p>
              <Feature icon={<IconMeal />} title="Alimentazione" text="Pasti rispetto al target, piano settimanale e lista della spesa." />
              <Feature
                icon={<IconDumbbell />}
                title="Allenamento"
                text="Scheda corta, media o lunga, adatta a palestra, casa o corsa e all'attrezzatura che hai."
                tone="allenamento"
              />
              <Feature icon={<IconSparkle />} title="Coach AI" text="Propone piano e scheda e li rivede ogni settimana. Niente cambia senza il tuo ok." />
            </>
          )}

          {id === 'me' && (
            <>
              <Title text="Chi sei" sub="Servono per calcolare il tuo fabbisogno calorico." />
              <Segmented
                value={s.sex}
                options={[
                  { value: 'm', label: 'Uomo' },
                  { value: 'f', label: 'Donna' },
                ]}
                onChange={(v) => set('sex', v)}
              />
              <Field label="Data di nascita">
                <Input type="date" max={todayISO()} {...text('birthDate')} />
              </Field>
              {s.birthDate && !plausibleBirthDate(s.birthDate, todayISO()) && (
                <p className="text-sm text-amber-600">Controlla la data di nascita: tocca il campo e scorri fino al tuo anno.</p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <Field label="Altezza" hint="cm">
                  <Input inputMode="decimal" placeholder="178" {...text('heightCm')} />
                </Field>
                <Field label="Peso di oggi" hint="kg">
                  <Input inputMode="decimal" placeholder="80,5" {...text('weightKg')} />
                </Field>
              </div>
              <Field label="Giornata tipo" hint="senza contare l'allenamento">
                <div className="space-y-2">
                  <Chips
                    scroll
                    options={ACTIVITY_LEVELS.map((a) => ({ value: a, label: ACTIVITY[a].label.split(' (')[0]! }))}
                    value={[s.activityLevel]}
                    onChange={(v) => {
                      const next = v.find((a) => a !== s.activityLevel)
                      if (next) set('activityLevel', next as ActivityLevel)
                    }}
                  />
                  <p className="text-xs text-neutral-500">{ACTIVITY[s.activityLevel].label.split(' (')[1]?.replace(')', '')}</p>
                </div>
              </Field>
            </>
          )}

          {id === 'goal' && (
            <>
              <Title text="Qual è il tuo obiettivo?" />
              <div className="space-y-1.5">
                {GOALS.map((g) => (
                  <Choice key={g} selected={s.goal === g} title={GOAL_LABELS[g]} text={GOAL_HINTS[g]} onClick={() => set('goal', g)} />
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                {hasRate && (
                  <Field label="Ritmo" hint="kg/sett.">
                    <Input inputMode="decimal" placeholder={String(DEFAULT_RATE[s.goal]).replace('.', ',')} {...text('rateKgPerWeek')} />
                  </Field>
                )}
                <Field label="Peso obiettivo" hint="kg">
                  <Input inputMode="decimal" placeholder="facoltativo" {...text('targetWeightKg')} />
                </Field>
              </div>
              {s.goal === 'dimagrire' && (
                <p className="text-xs text-neutral-500">Consigliato 0,3–0,7 kg a settimana. L'app non scende mai sotto il tuo metabolismo basale.</p>
              )}
            </>
          )}

          {id === 'food' && (
            <>
              <Title text="Cosa mangi volentieri?" sub="Il coach ne tiene conto quando ti propone i pasti." />
              <Field label="Cosa non mangi" hint="allergie, intolleranze, cibi che non ti piacciono">
                <TextArea placeholder="es. lattosio, frutti di mare, coriandolo" {...area('excludedFoods')} />
              </Field>
              <Field label="Preferenze e abitudini">
                <TextArea rows={3} placeholder="es. colazione dolce, pranzo veloce in ufficio, cucino la sera" {...area('foodPreferences')} />
              </Field>
              <Field label="Note" hint="facoltativo">
                <TextArea placeholder="es. mangio fuori il venerdì, non faccio spuntini" {...area('nutritionNotes')} />
              </Field>
            </>
          )}

          {id === 'training' && (
            <>
              <Title text="Come vuoi allenarti?" />
              <Field label="Esperienza">
                <Segmented
                  value={s.experience}
                  options={(['principiante', 'intermedio', 'avanzato'] as const).map((x) => ({ value: x, label: EXPERIENCE_LABELS[x] }))}
                  onChange={(v) => set('experience', v)}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Giorni a settimana">
                  <Input inputMode="numeric" {...text('trainingDaysPerWeek')} />
                </Field>
                <Field label="Minuti a sessione">
                  <Input inputMode="numeric" {...text('sessionMinutes')} />
                </Field>
              </div>
              {!!parseDecimal(s.sessionMinutes) && (
                <p className="text-xs text-neutral-500">
                  Ogni allenamento in tre versioni: corta ~{levelMinutes(parseDecimal(s.sessionMinutes)!)[1]}', media ~
                  {levelMinutes(parseDecimal(s.sessionMinutes)!)[2]}', lunga ~{levelMinutes(parseDecimal(s.sessionMinutes)!)[3]}'.
                </p>
              )}
              <Field label="Dove ti alleni" hint="anche più di uno; la corsa è all'aperto">
                <Chips scroll options={[...PLACES]} value={s.trainingPlaces} onChange={(v) => set('trainingPlaces', v)} />
              </Field>
              {isGym && <p className="text-xs text-neutral-500">In palestra c'è tutto: non serve indicare l'attrezzatura.</p>}
              <EquipmentByPlaceInput places={s.trainingPlaces} value={s.equipmentByPlace} onChange={(v) => set('equipmentByPlace', v)} />
            </>
          )}

          {id === 'why' && (
            <>
              <Title text="Cosa vuoi ottenere?" sub="Il coach costruisce la scheda su questo." />
              <Field label="Il tuo obiettivo">
                <TextArea rows={4} placeholder="es. correre una 10 km sotto i 50' a marzo, fare 10 trazioni, tornare in forma" {...area('trainingNotes')} />
              </Field>
              <Field label="Infortuni o limitazioni" hint="facoltativo">
                <TextArea rows={3} placeholder="es. spalla destra, niente salti" {...area('injuries')} />
              </Field>
            </>
          )}

          {id === 'done' && result && <Done snap={result} />}
        </div>

        {issues.map((i) => (
          <p key={i} className="px-4 pb-2 text-sm text-amber-600">
            {i}
          </p>
        ))}
        {error && <p className="px-4 pb-2 text-sm text-red-600">{error}</p>}
        {id !== 'done' && (
          <div className="flex gap-2 px-4">
            {step > 0 && (
              <Button variant="secondary" onClick={() => setStep(step - 1)}>
                Indietro
              </Button>
            )}
            <Button className="flex-1 py-3 text-base" disabled={!valid || saving} onClick={() => (id === 'why' ? finish() : setStep(step + 1))}>
              {id === 'welcome' ? 'Iniziamo' : id === 'why' ? (saving ? 'Calcolo…' : 'Calcola il mio piano') : 'Avanti'}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

// Last step: the computed targets, then hand off to the plan and the coach.
function Done({ snap }: { snap: ProfileSnapshot }) {
  const navigate = useNavigate()
  const ask = useRequestProposal()
  const t = snap.targets
  if (!t) return <p className="text-sm text-neutral-600">Profilo salvato. Manca il peso per calcolare i target.</p>

  // The targets are already live (they come from the profile): one tap asks the coach for a program.
  const start = () => ask.mutate({ kind: 'scheda', request: null }, { onSuccess: (p) => navigate({ to: '/coach/$id', params: { id: String(p.id) } }) })

  return (
    <>
      <Title text="Ecco i tuoi numeri" sub="Calcolati dall'app con formule standard e limiti di sicurezza." />
      <div className="grid grid-cols-3 gap-2 text-center">
        <Num label="Metabolismo basale" value={t.bmr} />
        <Num label="Fabbisogno" value={t.tdee} />
        <Num label="Target giornaliero" value={t.kcalTarget} strong />
      </div>
      <p className="text-center text-sm">
        Proteine <b>{t.protein} g</b> · Carboidrati <b>{t.carbs} g</b> · Grassi <b>{t.fat} g</b>
      </p>
      {t.warnings.map((w) => (
        <p key={w} className="text-sm text-amber-700">
          {w}
        </p>
      ))}
      <div className="space-y-2 rounded-xl bg-accent-50 p-4 text-sm text-accent-900">
        <p className="font-semibold">Prossimo passo</p>
        <p>
          Questi target sono già attivi in tutta l'app. Ora chiedo al coach una scheda di allenamento su misura: in 1–2 minuti avrai una bozza da approvare.
        </p>
      </div>
      {ask.error && <p className="text-sm text-red-600">{ask.error.message}</p>}
      <Button className="w-full py-3 text-base" disabled={ask.isPending} onClick={start}>
        Crea la mia scheda con il coach
      </Button>
      <Button variant="secondary" className="w-full" onClick={() => navigate({ to: '/progressi' })}>
        Più tardi, vado all'app
      </Button>
    </>
  )
}

function Title({ text, sub }: { text: string; sub?: string }) {
  return (
    <div className="space-y-1">
      <h1>{text}</h1>
      {sub && <p className="text-sm text-neutral-500">{sub}</p>}
    </div>
  )
}

function Choice({ selected, title, text, onClick }: { selected: boolean; title: string; text: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        selected
          ? 'w-full rounded-2xl border-2 border-accent-600 bg-accent-50 px-4 py-2.5 text-left'
          : 'w-full rounded-2xl border-2 border-neutral-200 px-4 py-2.5 text-left'
      }
    >
      <p className="font-semibold">{title}</p>
      {text && <p className="text-xs text-neutral-500">{text}</p>}
    </button>
  )
}

function Feature({ icon, title, text, tone }: { icon: ReactNode; title: string; text: string; tone?: 'allenamento' }) {
  return (
    <div data-section={tone} className="flex gap-3 rounded-2xl bg-neutral-50 p-3.5">
      <span className="shrink-0 rounded-full bg-accent-100 p-2 text-accent-700">{icon}</span>
      <div>
        <p className="font-semibold">{title}</p>
        <p className="text-sm text-neutral-600">{text}</p>
      </div>
    </div>
  )
}

function Num({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className="rounded-xl bg-neutral-50 p-2">
      <p className={strong ? 'font-display text-4xl leading-none font-extrabold text-accent-600' : 'font-display text-4xl leading-none font-extrabold'}>
        {value}
      </p>
      <p className="text-xs text-neutral-500">{label}</p>
    </div>
  )
}
