import { useState, type ReactNode } from 'react'
import { t } from '@/web/lib/i18n'
import { capitalize, muscleLabel, useExercises, type Exercise } from '@/web/lib/training'
import { ExerciseThumb } from './ExerciseMedia'
import { IconDumbbell } from './icons'
import { Input } from './ui'

const CARDIO = 'cardio'

// The main muscle of an exercise, or "cardio": how the browse list groups the catalog (as Oggi groups a day).
const groupOf = (e: Pick<Exercise, 'kind' | 'muscles'>) => (e.kind === 'cardio' ? CARDIO : (e.muscles[0] ?? ''))

type RowExercise = Pick<Exercise, 'name' | 'kind' | 'equipment' | 'media'>

// What an exercise needs, in a few words: its equipment ("manubri, panca"), and the kind when it is not
// weights ("sbarra trazioni · corpo libero"); the kind alone when it needs nothing.
function needs(e: RowExercise) {
  const eq = t.training.equipment as Record<string, string | undefined>
  const gear = e.equipment.map((x) => eq[x] ?? x).join(', ')
  const kind = e.kind === 'pesi' ? '' : t.labels.kinds[e.kind].toLocaleLowerCase()
  return [gear, kind].filter(Boolean).join(' · ') || t.labels.kinds[e.kind]
}

/*
  One exercise to choose, as every exercise list of the app shows it: its photo, its name, what it needs
  (so in the gym one picks by what is free), an optional tag and what a tap does (› by default).
*/
export function ExerciseRow({
  exercise,
  onPick,
  tag,
  trailing,
  disabled,
}: {
  exercise: RowExercise
  onPick: () => void
  tag?: ReactNode
  trailing?: ReactNode
  disabled?: boolean
}) {
  return (
    <button type="button" disabled={disabled} className="flex w-full items-center gap-3 py-2 text-left" onClick={onPick}>
      <ExerciseThumb media={exercise.media} className="size-12" fallback={<IconDumbbell className="size-5 text-neutral-400" />} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-neutral-900">{exercise.name}</span>
        <span className="block truncate text-xs text-neutral-500">{needs(exercise)}</span>
      </span>
      {tag}
      {trailing ?? (
        <span aria-hidden className="shrink-0 text-lg text-neutral-400">
          ›
        </span>
      )}
    </button>
  )
}

/*
  Search the exercise catalog. Without a search: `empty` if given; with `browse`, chips of muscle groups
  (plus cardio) and the catalog's exercises for the chosen one, starting from `browse.group`; exercises in
  `browse.exclude` (already in the day) are left out. New exercises are not created here (removed on
  2026-12-02: never used; the catalog grows from the coach and the trainer's imports).
*/
export function ExercisePicker({
  onPick,
  placeholder = t.training.exercisePicker.add,
  browse,
  empty,
  resultsLabel,
}: {
  onPick: (e: Exercise) => void
  placeholder?: string
  browse?: { group?: string | null; exclude?: number[] }
  empty?: ReactNode
  // A title over the search results (the swap sheet says "Nel catalogo").
  resultsLabel?: string
}) {
  const [q, setQ] = useState('')
  const { data } = useExercises(q.trim())
  const term = q.trim()
  // The search also finds other names and equipment ("panca" finds what needs a bench): exercises whose own
  // name matches come first, those starting with it before the others, so the top 8 are the likely ones.
  const rank = (name: string) => {
    const n = name.toLocaleLowerCase()
    const q = term.toLocaleLowerCase()
    return n.startsWith(q) ? 0 : n.includes(q) ? 1 : 2
  }
  const hits = term ? [...(data ?? [])].sort((a, b) => rank(a.name) - rank(b.name)).slice(0, 8) : []
  const pick = (e: Exercise) => {
    onPick(e)
    setQ('')
  }

  return (
    <div className="space-y-2">
      <Input type="search" placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)} />
      {term && (
        <>
          {resultsLabel && hits.length > 0 && <p className="pt-1 text-[11px] font-bold tracking-wider text-neutral-500 uppercase">{resultsLabel}</p>}
          <ul className="divide-y divide-neutral-200">
            {hits.map((e) => (
              <li key={e.id}>
                <ExerciseRow exercise={e} onPick={() => pick(e)} />
              </li>
            ))}
          </ul>
          {data && !hits.length && <p className="py-2 text-sm text-neutral-500">{t.training.exercisePicker.noResults}</p>}
        </>
      )}
      {!term && empty}
      {!term && !empty && browse && data && <Browse all={data} start={browse.group} exclude={browse.exclude ?? []} onPick={pick} />}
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
            <ExerciseRow
              exercise={e}
              onPick={() => onPick(e)}
              trailing={
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-lg font-bold text-accent-700" aria-hidden>
                  +
                </span>
              }
            />
          </li>
        ))}
        {!list.length && <li className="py-3 text-sm text-neutral-500">{t.training.exercisePicker.noneLeft}</li>}
      </ul>
    </>
  )
}
