import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { Button, Chips, Field, Input, Loading, Segmented, TextArea } from '@/web/components/ui'
import { ACTIVITY, ACTIVITY_LEVELS, DEFAULT_RATE, GOALS, GOAL_LABELS, plausibleBirthDate } from '@/shared/energy'
import { todayISO } from '@/web/lib/diary'
import { parseDecimal } from '@/web/lib/num'
import { EquipmentByPlaceInput } from '@/web/components/EquipmentByPlace'
import {
  EXPERIENCE_LABELS,
  PLACES,
  rangeIssue,
  useProfile,
  useResetAdjustment,
  useSaveProfile,
  type ProfileInput,
  type ProfileSnapshot,
} from '@/web/lib/profile'

export const Route = createFileRoute('/profilo/modifica')({ component: EditProfile })

function EditProfile() {
  const { data, isLoading } = useProfile()
  const navigate = useNavigate()
  const save = useSaveProfile()
  if (isLoading || !data) return <Loading />
  return (
    <section className="space-y-6">
      <Link to="/profilo" className="text-sm text-neutral-500">
        ← Profilo
      </Link>
      <div className="flex items-center justify-between gap-3">
        <h1>Modifica profilo</h1>
        <Link to="/benvenuto" className="shrink-0 text-sm font-semibold text-accent-700">
          Configurazione guidata
        </Link>
      </div>
      {data.adjustment.kcal !== 0 && <AdjustmentNotice kcal={data.adjustment.kcal} note={data.adjustment.note} />}
      <ProfileForm snap={data} save={save} onSaved={() => navigate({ to: '/profilo' })} />
    </section>
  )
}

const H = ({ children }: { children: string }) => <h2 className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">{children}</h2>

function ProfileForm({ snap, save, onSaved }: { snap: ProfileSnapshot; save: ReturnType<typeof useSaveProfile>; onSaved: () => void }) {
  const p = snap.profile
  const [f, setF] = useState({
    birthDate: p?.birthDate ?? '',
    sex: p?.sex ?? ('m' as const),
    heightCm: p ? String(p.heightCm) : '',
    activityLevel: p?.activityLevel ?? ('sedentario' as const),
    goal: p?.goal ?? ('mantenere' as const),
    rateKgPerWeek: p?.rateKgPerWeek != null ? String(p.rateKgPerWeek) : '',
    targetWeightKg: p?.targetWeightKg != null ? String(p.targetWeightKg) : '',
    excludedFoods: p?.excludedFoods ?? '',
    foodPreferences: p?.foodPreferences ?? '',
    nutritionNotes: p?.nutritionNotes ?? '',
    experience: p?.experience ?? ('principiante' as const),
    trainingDaysPerWeek: String(p?.trainingDaysPerWeek ?? 3),
    sessionMinutes: String(p?.sessionMinutes ?? 60),
    trainingPlaces: (p?.trainingPlaces ?? []) as string[],
    equipmentByPlace: p?.equipmentByPlace ?? {},
    injuries: p?.injuries ?? '',
    trainingNotes: p?.trainingNotes ?? '',
  })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((prev) => ({ ...prev, [k]: v }))
  const text = (k: 'birthDate' | 'heightCm' | 'rateKgPerWeek' | 'targetWeightKg' | 'trainingDaysPerWeek' | 'sessionMinutes') => ({
    value: f[k],
    onChange: (e: { target: { value: string } }) => set(k, e.target.value),
  })
  const area = (k: 'excludedFoods' | 'foodPreferences' | 'nutritionNotes' | 'injuries' | 'trainingNotes') => ({
    value: f[k],
    onChange: (e: { target: { value: string } }) => set(k, e.target.value),
  })

  const hasRate = f.goal === 'dimagrire' || f.goal === 'massa'
  const issues = [
    rangeIssue('heightCm', f.heightCm),
    hasRate ? rangeIssue('rateKgPerWeek', f.rateKgPerWeek) : null,
    rangeIssue('targetWeightKg', f.targetWeightKg),
    rangeIssue('trainingDaysPerWeek', f.trainingDaysPerWeek),
    rangeIssue('sessionMinutes', f.sessionMinutes),
  ].filter((x) => x != null)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const heightCm = parseDecimal(f.heightCm)
    if (!plausibleBirthDate(f.birthDate, todayISO()) || !heightCm || issues.length > 0) return
    save.mutate(
      {
        ...f,
        heightCm,
        rateKgPerWeek: hasRate ? parseDecimal(f.rateKgPerWeek) : null,
        targetWeightKg: parseDecimal(f.targetWeightKg),
        trainingDaysPerWeek: Math.round(parseDecimal(f.trainingDaysPerWeek) ?? 0),
        sessionMinutes: Math.round(parseDecimal(f.sessionMinutes) ?? 60),
        trainingPlaces: f.trainingPlaces as ProfileInput['trainingPlaces'],
      },
      { onSuccess: onSaved },
    )
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="space-y-3">
        <H>Chi sei</H>
        <Segmented
          value={f.sex}
          options={[
            { value: 'm', label: 'Uomo' },
            { value: 'f', label: 'Donna' },
          ]}
          onChange={(v) => set('sex', v)}
        />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Data di nascita">
            <Input type="date" required max={todayISO()} {...text('birthDate')} />
          </Field>
          <Field label="Altezza" hint="cm">
            <Input inputMode="decimal" required {...text('heightCm')} />
          </Field>
        </div>
        {f.birthDate && !plausibleBirthDate(f.birthDate, todayISO()) && (
          <p className="text-sm text-amber-600">Controlla la data di nascita: tocca il campo e scorri fino al tuo anno.</p>
        )}
        <Field label="Attività fuori dall'allenamento">
          <select
            className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-base text-neutral-900"
            value={f.activityLevel}
            onChange={(e) => set('activityLevel', e.target.value as typeof f.activityLevel)}
          >
            {ACTIVITY_LEVELS.map((a) => (
              <option key={a} value={a}>
                {ACTIVITY[a].label}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="space-y-3">
        <H>Obiettivo</H>
        <Chips
          options={GOALS.map((g) => ({ value: g, label: GOAL_LABELS[g] }))}
          value={[f.goal]}
          onChange={(v) => {
            const next = v.find((g) => g !== f.goal)
            if (next) set('goal', next as typeof f.goal)
          }}
        />
        <div className="grid grid-cols-2 gap-3">
          {hasRate && (
            <Field label="Ritmo" hint="kg/sett.">
              <Input inputMode="decimal" placeholder={String(DEFAULT_RATE[f.goal]).replace('.', ',')} {...text('rateKgPerWeek')} />
            </Field>
          )}
          <Field label="Peso obiettivo" hint="kg">
            <Input inputMode="decimal" {...text('targetWeightKg')} />
          </Field>
        </div>
      </div>

      <div className="space-y-3">
        <H>Alimentazione</H>
        <Field label="Cibi esclusi" hint="allergie, intolleranze, non graditi">
          <TextArea placeholder="es. lattosio, frutti di mare, coriandolo" {...area('excludedFoods')} />
        </Field>
        <Field label="Preferenze">
          <TextArea placeholder="es. colazione dolce, pranzo veloce, cucino la sera" {...area('foodPreferences')} />
        </Field>
        <Field label="Note">
          <TextArea {...area('nutritionNotes')} />
        </Field>
      </div>

      <div className="space-y-3">
        <H>Allenamento</H>
        <Segmented
          value={f.experience}
          options={(['principiante', 'intermedio', 'avanzato'] as const).map((x) => ({ value: x, label: EXPERIENCE_LABELS[x] }))}
          onChange={(v) => set('experience', v)}
        />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Giorni a settimana">
            <Input inputMode="numeric" {...text('trainingDaysPerWeek')} />
          </Field>
          <Field label="Minuti a sessione">
            <Input inputMode="numeric" {...text('sessionMinutes')} />
          </Field>
        </div>
        <Field label="Dove">
          <Chips options={[...PLACES]} value={f.trainingPlaces} onChange={(v) => set('trainingPlaces', v)} />
        </Field>
        <EquipmentByPlaceInput places={f.trainingPlaces} value={f.equipmentByPlace} onChange={(v) => set('equipmentByPlace', v)} />
        <Field label="Infortuni e limitazioni">
          <TextArea placeholder="es. spalla destra, niente salti" {...area('injuries')} />
        </Field>
        <Field label="Note">
          <TextArea placeholder="es. voglio preparare una 10 km a marzo" {...area('trainingNotes')} />
        </Field>
      </div>

      {issues.map((i) => (
        <p key={i} className="text-sm text-amber-600">
          {i}
        </p>
      ))}
      {save.error && <p className="text-sm text-red-600">{save.error.message}</p>}
      <Button type="submit" className="w-full" disabled={save.isPending || issues.length > 0}>
        Salva profilo
      </Button>
    </form>
  )
}

// The coach's correction over the computed target, and the way back.
function AdjustmentNotice({ kcal, note }: { kcal: number; note: string | null }) {
  const reset = useResetAdjustment()
  return (
    <div className="space-y-2 rounded-2xl bg-neutral-50 p-4 text-sm">
      <p>
        Il target include{' '}
        <b>
          {kcal > 0 ? '+' : ''}
          {kcal} kcal
        </b>{' '}
        decise dalla revisione del coach.
      </p>
      {note && <p className="text-xs text-neutral-500">{note}</p>}
      {reset.error && <p className="text-red-600">{reset.error.message}</p>}
      <Button variant="secondary" className="w-full" disabled={reset.isPending} onClick={() => reset.mutate()}>
        Torna al target calcolato
      </Button>
    </div>
  )
}
