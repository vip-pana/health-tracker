import { useState } from 'react'
import { t } from '@/web/lib/i18n'
import { useCreateExercise, useExercises, type Exercise } from '@/web/lib/training'
import { Input, Segmented } from './ui'

// Search the exercise catalog; can create a new exercise inline.
export function ExercisePicker({ onPick, placeholder = t.training.exercisePicker.add }: { onPick: (e: Exercise) => void; placeholder?: string }) {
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
    <div className="space-y-1">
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
    </div>
  )
}
