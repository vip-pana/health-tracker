import { t } from '@/web/lib/i18n'
import { muscleLabel } from '@/web/lib/training'
import { BACK, FRONT } from './body-map'

/*
  The muscles an exercise works, on a body seen from the front and from the back: the main one (the first
  of the catalog's list) in the area's colour, the others in a paler shade, the rest of the body grey; the
  names below. Fills the height it is given. The catalog's groups are wide ("spalle", "dorso"), so each
  colours every part of the drawing it covers.
  Drawings: "Body Muscles" (Apache-2.0), see body-map.ts; credited under the figures.
*/
const GROUPS: readonly [RegExp, string][] = [
  [/^chest-/, 'petto'],
  [/^(lats-|lower-back-|traps-)/, 'dorso'],
  [/^(shoulder-|deltoid-rear-)/, 'spalle'],
  [/^biceps-/, 'bicipiti'],
  [/^triceps-/, 'tricipiti'],
  [/^(abs-|obliques-|serratus-)/, 'core'],
  [/^quads-/, 'quadricipiti'],
  [/^hamstrings-/, 'femorali'],
  [/^gluteus-/, 'glutei'],
  [/^calves-/, 'polpacci'],
  [/^adductors-/, 'adduttori'],
]
const groupOf = (id: string) => GROUPS.find(([pattern]) => pattern.test(id))?.[1] ?? null

const MAIN = 'muscle-main fill-accent-600'
const OTHER = 'fill-accent-600/45'

/*
  The same two figures, small and with nothing else, laid over the exercise's photo (in its corner, on dark
  glass): fixed greys and the bright accent, as the photo is the background in both themes.
*/
export function MuscleFigures({ muscles, className = '' }: { muscles: string[]; className?: string }) {
  const fill = (id: string) => {
    const group = groupOf(id)
    const i = group ? muscles.indexOf(group) : -1
    return i === 0 ? 'fill-accent-500' : i > 0 ? 'fill-accent-500/50' : 'fill-[#5a5a60]'
  }
  return (
    <span aria-hidden className={`flex gap-[3px] ${className}`}>
      {[
        [FRONT, '0 0 35 93'],
        [BACK, '37 0 35 93'],
      ].map(([parts, viewBox]) => (
        <svg key={viewBox as string} viewBox={viewBox as string} className="h-full w-auto">
          {(parts as typeof FRONT).map(([id, d]) => (
            <path key={id} d={d} strokeWidth={0.2} className={`${fill(id)} stroke-[#000]`} />
          ))}
        </svg>
      ))}
    </span>
  )
}

/*
  `figuresClassName` styles the row of the two figures only (e.g. side padding to keep them clear of
  something in a corner); each figure fills half of it, as tall as the height allows.
*/
export function MuscleMap({ muscles, className = '', figuresClassName = '' }: { muscles: string[]; className?: string; figuresClassName?: string }) {
  const w = t.training.session
  const fill = (id: string) => {
    const group = groupOf(id)
    const i = group ? muscles.indexOf(group) : -1
    return i === 0 ? MAIN : i > 0 ? OTHER : 'muscle-rest fill-neutral-200'
  }
  const figure = (parts: typeof FRONT, viewBox: string, label: string) => (
    <div className="flex h-full min-w-0 flex-1 flex-col items-center gap-1">
      <svg viewBox={viewBox} aria-hidden className="min-h-0 w-full flex-1">
        {parts.map(([id, d]) => (
          <path key={id} d={d} strokeWidth={0.15} className={`${fill(id)} muscle-line stroke-neutral-100`} />
        ))}
      </svg>
      <span className="text-[10px] font-bold tracking-wider text-neutral-500 uppercase">{label}</span>
    </div>
  )
  return (
    <figure className={`flex flex-col gap-2 ${className}`}>
      <div className={`flex min-h-0 flex-1 justify-center gap-3 ${figuresClassName}`}>
        {figure(FRONT, '0 0 35 93', w.bodyFront)}
        {figure(BACK, '37 0 35 93', w.bodyBack)}
      </div>
      <figcaption className="space-y-1 text-center">
        <span className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm font-semibold">
          {muscles.map((m, i) => (
            <span key={m} className="flex items-center gap-1.5">
              <span aria-hidden className={`inline-block size-2.5 rounded-[3px] ${i === 0 ? 'muscle-main bg-accent-600' : 'bg-accent-600/45'}`} />
              <span className="capitalize">{muscleLabel(m)}</span>
              {i === 0 && muscles.length > 1 && <span className="text-[10px] font-bold tracking-wider text-accent-700 uppercase">{w.primary}</span>}
            </span>
          ))}
        </span>
        <span className="block text-[10px] text-neutral-400">Body Muscles · Apache-2.0</span>
      </figcaption>
    </figure>
  )
}
