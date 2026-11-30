import { useState } from 'react'
import { t } from '@/web/lib/i18n'
import { capitalize, muscleLabel, useCreateExercise, useExercises, type Exercise } from '@/web/lib/training'
import { ExerciseThumb } from './ExerciseMedia'
import { IconDumbbell } from './icons'
import { Input, Segmented } from './ui'

const CARDIO = 'cardio'

// The main muscle of an exercise, or "cardio": how the browse list groups the catalog (as Oggi groups a day).
const groupOf = (e: Pick<Exercise, 'kind' | 'muscles'>) => (e.kind === 'cardio' ? CARDIO : (e.muscles[0] ?? ''))

/*
  Search the exercise catalog; can create a new exercise inline. With `browse` the empty search is not
  empty: chips of muscle groups (plus cardio) and the catalog's exercises for the chosen one, with their
  photo, starting from `browse.group`; exercises in `browse.exclude` (already in the day) are left out.
*/
export function ExercisePicker({
  onPick,
  placeholder = t.training.exercisePicker.add,
  browse,
}: {
  onPick: (e: Exercise) => void
  placeholder?: string
  browse?: { group?: string | null; exclude?: number[] }
}) {
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<Exercise['kind']>('pesi')
  const { data } = useExercises(q.trim())
  const create = useCreateExercise()
  const term = q.trim()
  const hits = term ? (data ?? []).slice(0, 8) : []
  const exact = hits.some((e) => e.name.toLowerCase() === term.toLowerCase())
  const pick = (e: Exercise) => {
    onPick(e)
    setQ('')
  }

  return (
    <div className="space-y-2">
      <Input type="search" placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)} />
      {term && (
        <ul className="divide-y divide-neutral-200 rounded-xl bg-neutral-100">
          {hits.map((e) => (
            <li key={e.id}>
              <button type="button" className="w-full px-3 py-2.5 text-left" onClick={() => pick(e)}>
                {e.name} <span className="text-xs text-neutral-400">· {t.labels.kinds[e.kind]}</span>
              </button>
            </li>
          ))}
          {!exact && (
            <li className="space-y-2 p-3">
              <Segmented
                value={kind}
                options={(['pesi', 'corpo_libero', 'cardio'] as const).map((k) => ({ value: k, label: t.labels.kinds[k] }))}
                onChange={setKind}
              />
              <button
                type="button"
                className="font-medium text-accent-700"
                disabled={create.isPending}
                onClick={() => create.mutate({ name: term, kind, compound: false, muscles: [], equipment: [] }, { onSuccess: pick })}
              >
                {t.training.exercisePicker.create(term)}
              </button>
              {create.error && <p className="text-sm text-red-600">{create.error.message}</p>}
            </li>
          )}
        </ul>
      )}
      {!term && browse && data && <Browse all={data} start={browse.group} exclude={browse.exclude ?? []} onPick={pick} />}
    </div>
  )
}

function Browse({ all, start, exclude, onPick }: { all: Exercise[]; start?: string | null; exclude: number[]; onPick: (e: Exercise) => void }) {
  // Groups in the order of the muscle names (petto, dorso, spalle…), then anything else, cardio last.
  const known = Object.keys(t.training.muscles)
  const present = [...new Set(all.map(groupOf).filter(Boolean))]
  const groups = [
    ...known.filter((m) => present.includes(m)),
    ...present.filter((m) => m !== CARDIO && !known.includes(m)),
    ...(present.includes(CARDIO) ? [CARDIO] : []),
  ]
  const [group, setGroup] = useState(start && groups.includes(start) ? start : (groups[0] ?? ''))
  const list = all.filter((e) => groupOf(e) === group && !exclude.includes(e.id))
  return (
    <>
      <div className="-mx-5 no-scrollbar flex gap-1.5 overflow-x-auto px-5">
        {groups.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGroup(g)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs whitespace-nowrap ${
              g === group ? 'bg-accent-600 font-bold text-white' : 'bg-neutral-100 font-semibold text-neutral-600'
            }`}
          >
            {g === CARDIO ? t.labels.kinds.cardio : capitalize(muscleLabel(g))}
          </button>
        ))}
      </div>
      <ul className="divide-y divide-neutral-200">
        {list.map((e) => (
          <li key={e.id}>
            <button type="button" className="flex w-full items-center gap-3 py-2 text-left" onClick={() => onPick(e)}>
              <ExerciseThumb media={e.media} className="size-11" fallback={<IconDumbbell className="size-5 text-neutral-400" />} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-neutral-900">{e.name}</span>
                <span className="block truncate text-xs text-neutral-500">{t.labels.kinds[e.kind]}</span>
              </span>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-lg font-bold text-accent-700" aria-hidden>
                +
              </span>
            </button>
          </li>
        ))}
        {!list.length && <li className="py-3 text-sm text-neutral-500">{t.training.exercisePicker.noneLeft}</li>}
      </ul>
    </>
  )
}
