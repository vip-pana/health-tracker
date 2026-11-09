import { intl } from '@/web/lib/i18n'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { Pager, PagerSkeleton, Screen } from '@/web/components/Pager'
import { Sheet } from '@/web/components/Sheet'
import { ACTIVITY, GOAL_LABELS, ageOn } from '@/shared/energy'
import { PLACE_LABELS, levelMinutes, type Place } from '@/shared/training'
import { todayISO } from '@/web/lib/diary'
import { EXPERIENCE_LABELS, profileQuery, useProfile, type ProfileSnapshot } from '@/web/lib/profile'
import { prefetch } from '@/web/lib/query'

export const Route = createFileRoute('/profilo/')({ loader: () => prefetch(profileQuery()), component: ProfileView })

// Read-only: what the app knows about you. Changes happen in "Modifica profilo".
function ProfileView() {
  const { data, isLoading } = useProfile()
  const [how, setHow] = useState(false)
  if (isLoading || !data)
    return (
      <Screen title="Profilo">
        <PagerSkeleton />
      </Screen>
    )
  const p = data.profile

  const edit = (
    <Link to="/profilo/modifica" className="shrink-0 rounded-full bg-neutral-100 px-4 py-2 text-xs font-bold tracking-wide uppercase">
      Modifica
    </Link>
  )
  if (!p || !data.targets || !data.base || !data.weight)
    return (
      <Screen title="Profilo" action={p ? edit : undefined}>
        <Missing snap={data} />
      </Screen>
    )
  const { targets, base, weight, adjustment } = data
  const m = levelMinutes(p.sessionMinutes)

  // One screen, three cards: you and your numbers, food, training. How the numbers are computed opens in a sheet.
  return (
    <Screen title="Profilo" action={edit}>
      <Pager
        pages={[
          {
            key: 'you',
            label: 'Tu',
            content: (
              <div className="space-y-3">
                <div className="space-y-2 rounded-3xl bg-neutral-50 p-4">
                  <div className="grid grid-cols-3 text-center">
                    <Num label="Basale" value={targets.bmr} />
                    <Num label="Fabbisogno" value={targets.tdee} />
                    <Num label="Target" value={targets.kcalTarget} strong />
                  </div>
                  <p className="text-center text-sm">
                    P <b>{targets.protein} g</b> · C <b>{targets.carbs} g</b> · G <b>{targets.fat} g</b>
                  </p>
                  {adjustment.kcal !== 0 && (
                    <p className="text-center text-xs text-neutral-500">
                      Calcolato {base.kcalTarget} kcal, {adjustment.kcal > 0 ? '+' : ''}
                      {adjustment.kcal} dal coach
                    </p>
                  )}
                  <button type="button" className="block w-full text-center text-xs font-semibold text-accent-700" onClick={() => setHow(true)}>
                    Come è calcolato
                  </button>
                </div>
                <Card>
                  <Row label="Chi sei" value={`${p.sex === 'm' ? 'Uomo' : 'Donna'}, ${ageOn(p.birthDate, todayISO())} anni`} />
                  <Row label="Corpo" value={`${p.heightCm} cm · ${weight.weightKg.toLocaleString(intl)} kg`} />
                  <Row label="Giornata tipo" value={ACTIVITY[p.activityLevel].label.split(' (')[0]!} />
                  <Row
                    label="Obiettivo"
                    value={`${GOAL_LABELS[p.goal]}${p.rateKgPerWeek != null ? ` · ${p.rateKgPerWeek.toLocaleString(intl)} kg/sett.` : ''}`}
                  />
                  <Row label="Peso obiettivo" value={p.targetWeightKg != null ? `${p.targetWeightKg.toLocaleString(intl)} kg` : '—'} />
                </Card>
              </div>
            ),
          },
          {
            key: 'food',
            label: 'Cibo',
            content: (
              <Card>
                <Row label="Non mangi" value={p.excludedFoods || '—'} />
                <Row label="Preferenze" value={p.foodPreferences || '—'} />
                <Row label="Note" value={p.nutritionNotes || '—'} />
              </Card>
            ),
          },
          {
            key: 'training',
            label: 'Allenamento',
            content: (
              <Card>
                <Row label="Livello" value={EXPERIENCE_LABELS[p.experience]} />
                <Row label="Tempo" value={`${p.trainingDaysPerWeek} giorni × ${p.sessionMinutes}' (${m[1]}'–${m[3]}')`} />
                <Row label="Dove" value={p.trainingPlaces.map((x) => PLACE_LABELS[x as Place]).join(', ') || '—'} />
                {(['casa', 'aperto'] as const)
                  .filter((x) => p.trainingPlaces.includes(x))
                  .map((x) => (
                    <Row key={x} label={`Attrezzi ${PLACE_LABELS[x].toLowerCase()}`} value={p.equipmentByPlace[x]?.join(', ') || 'nessuno'} />
                  ))}
                <Row label="Vuoi ottenere" value={p.trainingNotes || '—'} />
                <Row label="Limitazioni" value={p.injuries || '—'} />
              </Card>
            ),
          },
        ]}
      />
      {how && (
        <Sheet title="Come è calcolato" onClose={() => setHow(false)}>
          <ul className="list-disc space-y-1.5 pl-4">
            <li>
              Peso {weight.weightKg.toLocaleString(intl)} kg (media 7 giorni al {weight.asOf}), {targets.age} anni.
            </li>
            <li>Metabolismo basale (Mifflin-St Jeor): {targets.bmr} kcal.</li>
            <li>
              Fabbisogno = basale × {ACTIVITY[p.activityLevel].factor} (attività fuori dall'allenamento) = {targets.tdee} kcal. Nei giorni di allenamento si
              aggiunge la stima della sessione.
            </li>
            <li>
              {targets.dailyDelta === 0
                ? 'Nessun deficit o surplus.'
                : `${targets.dailyDelta < 0 ? 'Deficit' : 'Surplus'} di ${Math.abs(targets.dailyDelta)} kcal/giorno ≈ ${targets.rateKgPerWeek.toLocaleString(intl)} kg a settimana.`}
            </li>
            <li>Proteine in g per kg secondo l'obiettivo, grassi almeno 0,8 g/kg o il 25% delle kcal, il resto carboidrati.</li>
            <li>È il target usato in tutta l'app e si aggiorna da solo quando cambiano peso o profilo.</li>
            {adjustment.note && <li>{adjustment.note}.</li>}
          </ul>
          {targets.warnings.map((w) => (
            <p key={w} className="text-amber-700">
              {w}
            </p>
          ))}
        </Sheet>
      )}
    </Screen>
  )
}

// Before the numbers can be computed: what is missing and where to add it.
function Missing({ snap }: { snap: ProfileSnapshot }) {
  if (!snap.profile)
    return (
      <Link to="/benvenuto" className="block rounded-3xl bg-accent-50 p-5 text-sm text-accent-800">
        Prima volta? <b>Fai la configurazione guidata</b>: 2 minuti per profilo, obiettivo e target →
      </Link>
    )
  return (
    <p className="rounded-3xl bg-neutral-50 p-5 text-sm text-neutral-600">
      Manca il peso: registralo in{' '}
      <Link to="/alimentazione" className="font-medium text-accent-700">
        Alimentazione → Oggi
      </Link>{' '}
      per calcolare i target.
    </p>
  )
}

function Card({ children }: { children: ReactNode }) {
  return <dl className="divide-y divide-neutral-200 rounded-3xl bg-neutral-50 px-4 py-1">{children}</dl>
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-2.5 text-sm [@media(max-height:700px)]:py-2">
      <dt className="shrink-0 text-neutral-500">{label}</dt>
      {/* Long free text stays on two lines; the full text is in "Modifica". */}
      <dd className="line-clamp-2 min-w-0 text-right [@media(max-height:700px)]:line-clamp-1">{value}</dd>
    </div>
  )
}

function Num({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div>
      <p className={strong ? 'font-display text-4xl leading-none font-extrabold text-accent-600' : 'font-display text-4xl leading-none font-extrabold'}>
        {value}
      </p>
      <p className="text-xs text-neutral-500">{label}</p>
    </div>
  )
}
