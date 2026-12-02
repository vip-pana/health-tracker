import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { t } from '@/web/lib/i18n'

/*
  The movement in two images (start and end position) cross-fading in a loop, so it reads like a
  slow animation. Tap to pause on one frame. Two sources (see scripts/exercise-images.ts):
  `ek-…` = Everkinetic line drawings (CC BY-SA, credited on the image), shown inverted (white
  lines on black) to sit in the dark theme; otherwise photos from free-exercise-db (public domain).
  Fills the room it's given; renders nothing for exercises without photos. A photo fills the box (cropped)
  when that cuts at most a quarter of it, otherwise it shows whole on a blurred copy of itself. `overlay`:
  controls laid over the images (the session card puts its muscles, its cue and "Come si fa" there).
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

// Width/height of each photo once loaded: a card shown again (or another card with the same photo) knows at
// once whether it fills the box, instead of showing it whole for a frame and then zooming in.
const ratios = new Map<string, number>()
// Filling the box (cropping) is fine when it cuts at most a quarter of the photo.
const fills = (width: number, height: number, ratio: number) => Math.min(width / height / ratio, ratio / (width / height)) >= 0.75

export function ExerciseMedia({
  media,
  name,
  className = '',
  overlay,
}: {
  media: string | null | undefined
  name: string
  className?: string
  overlay?: ReactNode
}) {
  const [frame, setFrame] = useState(0)
  const [paused, setPaused] = useState(false)
  const drawing = !!media?.startsWith('ek-')
  // Photos: width/height of the picture, and whether filling the box crops little enough to do it.
  const box = useRef<HTMLDivElement>(null)
  const [ratio, setRatio] = useState<number | null>(() => (media && ratios.get(media)) || null)
  // null until known: the photos stay hidden rather than showing in the wrong fit.
  const [cover, setCover] = useState<boolean | null>(null)
  // Another photo in the same box (the warm-up goes through its movements): start over for it.
  const [shown, setShown] = useState(media)
  if (shown !== media) {
    setShown(media)
    setRatio((media && ratios.get(media)) || null)
    setCover(null)
  }
  useEffect(() => {
    if (!media || paused) return
    const timer = setInterval(() => setFrame((f) => 1 - f), 1400)
    return () => clearInterval(timer)
  }, [media, paused])
  // Measured before the first paint, then kept up to date when the box changes size.
  useLayoutEffect(() => {
    const el = box.current
    if (!el || !ratio || drawing) return
    const { width, height } = el.getBoundingClientRect()
    if (width && height) setCover(fills(width, height, ratio))
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect
      if (width && height) setCover(fills(width, height, ratio))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [ratio, drawing])
  const ready = drawing || cover !== null
  if (!media) return null
  const src = (i: number) => mediaSrc(media, i)
  const credit = drawing && <span className="text-[10px] text-neutral-500">Everkinetic · CC BY-SA</span>
  const dots = (
    <span className="flex gap-1">
      {[0, 1].map((i) => (
        <span key={i} className={frame === i ? 'size-1.5 rounded-full bg-[#fff]' : 'size-1.5 rounded-full bg-[#fff]/40'} />
      ))}
    </span>
  )

  return (
    <div ref={box} className={`relative w-full overflow-hidden rounded-2xl ${drawing ? 'line-drawing-bg bg-black' : 'bg-neutral-100'} ${className}`}>
      <button
        type="button"
        aria-label={paused ? t.training.media.play(name) : t.training.media.pause(name)}
        onClick={() => setPaused((p) => !p)}
        className="absolute inset-0 block size-full"
      >
        {/* Photos shown whole: the same picture, blurred, fills the letterbox around the real one. */}
        {!drawing && cover === false && (
          <img src={src(frame)} alt="" aria-hidden className="absolute inset-0 size-full scale-110 object-cover opacity-30 blur-xl" />
        )}
        {[0, 1].map((i) => (
          <img
            key={i}
            src={src(i)}
            alt={i === 0 ? t.training.media.start(name) : t.training.media.end(name)}
            loading="lazy"
            onLoad={
              i === 0
                ? (e) => {
                    const r = e.currentTarget.naturalWidth / e.currentTarget.naturalHeight
                    if (!r) return
                    ratios.set(media, r)
                    setRatio(r)
                  }
                : undefined
            }
            className={`absolute inset-0 size-full transition-opacity duration-500 ${cover ? 'object-cover' : 'object-contain'} ${drawing ? 'line-drawing p-3 invert' : ''} ${ready && frame === i ? 'opacity-100' : 'opacity-0'}`}
          />
        ))}
      </button>
      {overlay ? (
        // The top left and the bottom belong to the overlay: no frame dots, the credit at the top right.
        credit && <span className="pointer-events-none absolute top-2 right-3">{credit}</span>
      ) : (
        <>
          {credit && <span className="pointer-events-none absolute bottom-1.5 left-2.5">{credit}</span>}
          <span className="pointer-events-none absolute right-2 bottom-2">{dots}</span>
        </>
      )}
      {overlay}
    </div>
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
