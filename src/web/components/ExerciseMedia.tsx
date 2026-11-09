import { useEffect, useState } from 'react'
import { t } from '@/web/lib/i18n'

/*
  The movement in two images (start and end position) cross-fading in a loop, so it reads like a
  slow animation. Tap to pause on one frame. Two sources (see scripts/exercise-images.ts):
  `ek-…` = Everkinetic line drawings (CC BY-SA, credited on the image), shown inverted (white
  lines on black) to sit in the dark theme; otherwise photos from free-exercise-db (public domain).
  Fills the room it's given; renders nothing for exercises without photos.
*/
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
  const src = (i: number) => `/exercises/${media}/${i}.${drawing ? 'png' : 'jpg'}`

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
