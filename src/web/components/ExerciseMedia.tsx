import { useEffect, useState, type ReactNode } from 'react'
import { t } from '@/web/lib/i18n'

/*
  The movement in two images (start and end position) cross-fading in a loop, so it reads like a
  slow animation. Tap to pause on one frame. Two sources (see scripts/exercise-images.ts):
  `ek-…` = Everkinetic line drawings (CC BY-SA, credited on the image), shown inverted (white
  lines on black) to sit in the dark theme; otherwise photos from free-exercise-db (public domain).
  Fills the room it's given; renders nothing for exercises without photos.
*/
const mediaSrc = (media: string, i: number) => `/exercises/${media}/${i}.${media.startsWith('ek-') ? 'png' : 'jpg'}`

// A small still of the movement (its start position), for lists. Without photos: `fallback`.
export function ExerciseThumb({ media, fallback, className = '' }: { media: string | null | undefined; fallback?: ReactNode; className?: string }) {
  const drawing = !!media?.startsWith('ek-')
  return (
    <span
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl ${drawing ? 'line-drawing-bg bg-black' : 'bg-neutral-100'} ${className}`}
    >
      {media ? (
        <img src={mediaSrc(media, 0)} alt="" loading="lazy" className={`size-full object-cover ${drawing ? 'line-drawing p-1 invert' : ''}`} />
      ) : (
        fallback
      )}
    </span>
  )
}

export function ExerciseMedia({ media, name, className = '' }: { media: string | null | undefined; name: string; className?: string }) {
  const [frame, setFrame] = useState(0)
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (!media || paused) return
    const timer = setInterval(() => setFrame((f) => 1 - f), 1400)
    return () => clearInterval(timer)
  }, [media, paused])
  if (!media) return null
  const drawing = media.startsWith('ek-')
  const src = (i: number) => mediaSrc(media, i)

  return (
    <button
      type="button"
      aria-label={paused ? t.training.media.play(name) : t.training.media.pause(name)}
      onClick={() => setPaused((p) => !p)}
      className={`relative block w-full overflow-hidden rounded-2xl ${drawing ? 'line-drawing-bg bg-black' : 'bg-neutral-100'} ${className}`}
    >
      {/* Photos: the same picture, blurred, fills the letterbox around the real one. */}
      {!drawing && <img src={src(frame)} alt="" aria-hidden className="absolute inset-0 size-full scale-110 object-cover opacity-30 blur-xl" />}
      {[0, 1].map((i) => (
        <img
          key={i}
          src={src(i)}
          alt={i === 0 ? t.training.media.start(name) : t.training.media.end(name)}
          loading="lazy"
          className={`absolute inset-0 size-full object-contain transition-opacity duration-500 ${drawing ? 'line-drawing p-3 invert' : ''} ${frame === i ? 'opacity-100' : 'opacity-0'}`}
        />
      ))}
      {drawing && <span className="absolute bottom-1.5 left-2.5 text-[10px] text-neutral-500">Everkinetic · CC BY-SA</span>}
      <span className="absolute right-2 bottom-2 flex gap-1">
        {[0, 1].map((i) => (
          <span key={i} className={frame === i ? 'size-1.5 rounded-full bg-white' : 'size-1.5 rounded-full bg-white/40'} />
        ))}
      </span>
    </button>
  )
}

/*
  How to do a movement in words, where there are no photos: in the room the photos would take, as
  numbered steps (the text is split at its sentences and colons: "A quattro zampe: inarca la schiena…"
  becomes 1 A quattro zampe, 2 Inarca la schiena…), big enough to read from the floor or mid-set.
*/
export function HowTo({ text, className = '' }: { text: string; className?: string }) {
  const steps = text
    .split(/(?<=[.:;])\s+/)
    .map((x) => x.replace(/[.:;]$/, '').trim())
    .filter(Boolean)
    .map((x) => x.charAt(0).toLocaleUpperCase() + x.slice(1))
  return (
    <div className={`flex flex-col justify-center gap-3 rounded-2xl bg-accent-50 p-4 ring-1 ring-accent-200 ring-inset ${className}`}>
      <p className="text-[11px] font-bold tracking-wider text-accent-700 uppercase">{t.training.session.howTo}</p>
      <ol className="space-y-2.5">
        {steps.map((step, i) => (
          <li key={i} className="flex items-start gap-3">
            {steps.length > 1 && (
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-600 font-display text-sm font-extrabold text-white">
                {i + 1}
              </span>
            )}
            <span className="text-base leading-snug font-medium text-neutral-900">{step}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
