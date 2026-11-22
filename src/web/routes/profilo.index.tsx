import { intl, t } from '@/web/lib/i18n'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { Pager, PagerSkeleton, Screen } from '@/web/components/Pager'
import { Sheet } from '@/web/components/Sheet'
import { MacroLine } from '@/web/components/ui'
import { shortDate } from '@/web/components/WeekPicker'
import { ACTIVITY, ageOn } from '@/shared/energy'
import { levelMinutes, type Place } from '@/shared/training'
import { todayISO } from '@/web/lib/diary'
import { EXPERIENCE_LABELS, profileQuery, useProfile, warningText, type ProfileSnapshot } from '@/web/lib/profile'
import { prefetch } from '@/web/lib/query'

export const Route = createFileRoute('/profilo/')({ loader: () => prefetch(profileQuery()), component: ProfileView })

// Read-only: what the app knows about you. Changes happen in "Modifica profilo".
function ProfileView() {
  const P = t.progress.profile
  const { data, isLoading } = useProfile()
  const [how, setHow] = useState(false)
  if (isLoading || !data)
    return (
      <Screen title={P.title}>
        <PagerSkeleton />
      </Screen>
    )
  const p = data.profile

  const edit = (
    <Link to="/profilo/modifica" className="shrink-0 rounded-full bg-neutral-100 px-4 py-2 text-xs font-bold tracking-wide uppercase">
      {t.common.edit}
    </Link>
  )
  if (!p || !data.targets || !data.base || !data.weight)
    return (
      <Screen title={P.title} action={p ? edit : undefined}>
        <Missing snap={data} />
      </Screen>
    )
  const { targets, base, weight, adjustment } = data
  const m = levelMinutes(p.sessionMinutes)

  // One screen, three cards: you and your numbers, food, training. How the numbers are computed opens in a sheet.
  return (
    <Screen title={P.title} action={edit}>
      <Pager
        pages={[
          {
            key: 'you',
            label: P.tabs.you,
            content: (
              <div className="space-y-3">
                <div className="space-y-2 rounded-3xl bg-neutral-50 p-4">
                  <div className="grid grid-cols-3 text-center">
                    <Num label={P.bmr} value={targets.bmr} />
                    <Num label={P.tdee} value={targets.tdee} />
                    <Num label={P.target} value={targets.kcalTarget} strong />
                  </div>
                  <p className="text-center text-sm">
                    <MacroLine protein={targets.protein} carbs={targets.carbs} fat={targets.fat} unit=" g" strong />
                  </p>
                  {adjustment.kcal !== 0 && (
                    <p className="text-center text-xs text-neutral-500">{P.computed(base.kcalTarget, `${adjustment.kcal > 0 ? '+' : ''}${adjustment.kcal}`)}</p>
                  )}
                  <button type="button" className="block w-full text-center text-xs font-semibold text-accent-700" onClick={() => setHow(true)}>
                    {P.how}
                  </button>
                </div>
                <Card>
                  <Row label={P.who} value={P.whoValue(P.sex[p.sex], ageOn(p.birthDate, todayISO()))} />
                  <Row label={P.body} value={`${p.heightCm} cm · ${weight.weightKg.toLocaleString(intl)} kg`} />
                  <Row label={P.dayType} value={t.labels.activityLevels[p.activityLevel].label} />
                  <Row
                    label={P.goal}
                    value={`${t.labels.goals[p.goal]}${p.rateKgPerWeek != null ? ` · ${P.perWeek(p.rateKgPerWeek.toLocaleString(intl))}` : ''}`}
                  />
                  <Row label={P.targetWeight} value={p.targetWeightKg != null ? `${p.targetWeightKg.toLocaleString(intl)} kg` : '—'} />
                </Card>
              </div>
            ),
          },
          {
            key: 'food',
            label: P.tabs.food,
            content: (
              <Card>
                <Row label={P.excluded} value={p.excludedFoods || '—'} />
                <Row label={P.preferences} value={p.foodPreferences || '—'} />
                <Row label={P.notes} value={p.nutritionNotes || '—'} />
              </Card>
            ),
          },
          {
            key: 'training',
            label: P.tabs.training,
            content: (
              <Card>
                <Row label={P.level} value={EXPERIENCE_LABELS[p.experience]} />
                <Row label={P.time} value={P.timeValue(p.trainingDaysPerWeek, p.sessionMinutes, m[1], m[3])} />
                <Row label={P.where} value={p.trainingPlaces.map((x) => t.labels.places[x as Place]).join(', ') || '—'} />
                {(['casa', 'aperto'] as const)
                  .filter((x) => p.trainingPlaces.includes(x))
                  .map((x) => (
                    <Row key={x} label={P.equipmentAt(t.labels.places[x].toLowerCase())} value={p.equipmentByPlace[x]?.join(', ') || P.noEquipment} />
                  ))}
                <Row label={P.wants} value={p.trainingNotes || '—'} />
                <Row label={P.limits} value={p.injuries || '—'} />
              </Card>
            ),
          },
        ]}
      />
      {how && (
        <Sheet title={P.how} onClose={() => setHow(false)}>
          <ul className="list-disc space-y-1.5 pl-4">
            <li>{P.howWeight(weight.weightKg.toLocaleString(intl), shortDate(weight.asOf), targets.age)}</li>
            <li>{P.howBmr(targets.bmr)}</li>
            <li>{P.howTdee(ACTIVITY[p.activityLevel].factor, targets.tdee)}</li>
            <li>
              {targets.dailyDelta === 0
                ? P.howNoDelta
                : P.howDelta(targets.dailyDelta < 0, Math.abs(targets.dailyDelta), targets.rateKgPerWeek.toLocaleString(intl))}
            </li>
            <li>{P.howMacros}</li>
            <li>{P.howEverywhere}</li>
            {adjustment.note && <li>{adjustment.note}.</li>}
          </ul>
          {targets.warnings.map((w) => (
            <p key={w.code} className="text-amber-700">
              {warningText(w)}
            </p>
          ))}
        </Sheet>
      )}
    </Screen>
  )
}

// Before the numbers can be computed: what is missing and where to add it.
function Missing({ snap }: { snap: ProfileSnapshot }) {
  const P = t.progress.profile
  if (!snap.profile)
    return (
      <Link to="/benvenuto" className="block rounded-3xl bg-accent-50 p-5 text-sm text-accent-800">
        {P.firstTime}
        <b>{P.firstTimeLink}</b>
        {P.firstTimeAfter}
      </Link>
    )
  return (
    <p className="rounded-3xl bg-neutral-50 p-5 text-sm text-neutral-600">
      {P.missingWeight}{' '}
      <Link to="/alimentazione" className="font-medium text-accent-700">
        {P.missingWeightLink}
      </Link>{' '}
      {P.missingWeightAfter}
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
