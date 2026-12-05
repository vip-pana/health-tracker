import { useRef, useState } from 'react'
import { intl, t } from '@/web/lib/i18n'
import { useAnswerVideo, useSessionVideos, useUploadVideo, useVideoAnalysis, useVideoStatus, type VideoAnalysis } from '@/web/lib/video'
import { VIDEO_VIEW, videoMove, type VideoNote } from '@/shared/video'
import { Button, Loading } from './ui'
import { Sheet } from './Sheet'
import { IconVideo } from './icons'

const w = t.training.session.video

/*
  "Video" on a session card, for the exercises the analysis knows (shared/video.ts): film the set, send
  it, read how each rep went and say whether each observation is right (those answers are the data that
  make the analysis better). Hidden while the server has the analysis off.
*/
export function VideoButton({ sessionId, exercise }: { sessionId: number; exercise: { id: number; name: string } }) {
  const status = useVideoStatus()
  const move = videoMove(exercise.name)
  const [open, setOpen] = useState(false)
  if (!status.data?.enabled || !move) return null
  return (
    <>
      <button
        type="button"
        className="hit flex items-center gap-1 rounded-full bg-neutral-100 px-3 py-1.5 text-xs font-semibold text-neutral-600"
        onClick={() => setOpen(true)}
      >
        <IconVideo className="size-3.5" />
        {w.button}
      </button>
      {open && <VideoSheet sessionId={sessionId} exercise={exercise} view={VIDEO_VIEW[move]} onClose={() => setOpen(false)} />}
    </>
  )
}

function VideoSheet({
  sessionId,
  exercise,
  view,
  onClose,
}: {
  sessionId: number
  exercise: { id: number; name: string }
  view: keyof typeof w.where
  onClose: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const upload = useUploadVideo(sessionId)
  const list = useSessionVideos(sessionId, true)
  // The latest analysis of this exercise in this session (a new upload replaces it on screen).
  const latest = list.data?.find((a) => a.exerciseId === exercise.id)
  const [shown, setShown] = useState<number | null>(null)
  const analysis = useVideoAnalysis(shown ?? latest?.id ?? null)
  const pick = (files: FileList | null) => {
    const file = files?.[0]
    if (input.current) input.current.value = ''
    if (file) upload.mutate({ exerciseId: exercise.id, file }, { onSuccess: (a) => setShown(a.id) })
  }
  const a = analysis.data
  return (
    <Sheet title={w.title} onClose={onClose}>
      <div className="space-y-4">
        {/* capture: the phone opens its camera straight away; a file from the gallery works too. */}
        <input ref={input} type="file" accept="video/*" capture="environment" className="hidden" onChange={(e) => pick(e.target.files)} />
        {!a && !upload.isPending && (
          <div className="space-y-2 text-sm">
            <p>{w.intro}</p>
            <p className="font-semibold">{w.where[view]}</p>
            <p className="text-neutral-500">{w.tips}</p>
          </div>
        )}
        {upload.isPending && <Waiting text={w.uploading} />}
        {upload.error && <p className="text-sm text-red-600">{upload.error.message}</p>}
        {a && !upload.isPending && <Result a={a} />}
        {!upload.isPending && (!a || a.status === 'pronta' || a.status === 'errore') && (
          <Button type="button" className="w-full" onClick={() => input.current?.click()}>
            {a ? w.another : w.record}
          </Button>
        )}
      </div>
    </Sheet>
  )
}

function Waiting({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-neutral-100 px-4 py-3 text-sm">
      <Loading size="sm" />
      <span>{text}</span>
    </div>
  )
}

const sec = (s: number) => s.toLocaleString(intl, { maximumFractionDigits: 1 })

function Result({ a }: { a: VideoAnalysis }) {
  const answer = useAnswerVideo(a.id)
  if (a.status === 'in_coda') return <Waiting text={w.queued} />
  if (a.status === 'in_corso') return <Waiting text={w.running} />
  if (a.status === 'errore' || !a.result) return <p className="rounded-2xl bg-amber-500/10 px-3 py-2 text-sm text-amber-600">{w.failed}</p>
  const { reps, frames, lowConfidenceFrames } = a.result
  const said = (rep: number, note: VideoNote | null) => a.answers.find((x) => x.rep === rep && x.note === note)?.verdict
  const lowPct = frames ? Math.round((lowConfidenceFrames / frames) * 100) : 0
  return (
    <div className="space-y-3">
      <p className="font-display text-4xl leading-none font-extrabold uppercase">{reps.length ? w.reps(reps.length) : w.none}</p>
      {reps.length > 0 && <Verdict label={w.countRight} value={said(0, null)} onSay={(verdict) => answer.mutate({ rep: 0, note: null, verdict })} />}
      {lowPct >= 10 && <p className="text-xs text-amber-600">{w.lowLight(lowPct)}</p>}
      <ul className="divide-y divide-neutral-200 rounded-2xl bg-neutral-100 px-4">
        {reps.map((r) => (
          <li key={r.n} className="space-y-1.5 py-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-display text-xl font-extrabold uppercase">{w.rep(r.n)}</span>
              <span className="text-xs text-neutral-500">{w.timing(sec(r.downS), sec(r.upS))}</span>
            </div>
            {r.notes.length ? (
              r.notes.map((note) => (
                <Verdict key={note} label={w.notes[note]} warn value={said(r.n, note)} onSay={(verdict) => answer.mutate({ rep: r.n, note, verdict })} />
              ))
            ) : (
              <p className="text-sm text-accent-700">{w.clean}</p>
            )}
          </li>
        ))}
      </ul>
      {a.answers.length > 0 && <p className="text-xs text-neutral-500">{w.thanks}</p>}
    </div>
  )
}

// One observation with its "Giusta? Sì / No": the chosen answer stays lit.
function Verdict({ label, value, warn, onSay }: { label: string; value?: string; warn?: boolean; onSay: (v: 'giusta' | 'sbagliata') => void }) {
  const pill = (on: boolean) => `hit rounded-full px-3 py-1 text-xs font-semibold ${on ? 'bg-accent-600 text-white' : 'bg-neutral-200 text-neutral-700'}`
  return (
    <div className="flex items-center justify-between gap-2">
      <span className={`min-w-0 text-sm ${warn ? 'text-amber-600' : ''}`}>{label}</span>
      <span className="flex shrink-0 items-center gap-1.5">
        <span className="text-xs text-neutral-500">{w.right}</span>
        <button type="button" className={pill(value === 'giusta')} onClick={() => onSay('giusta')}>
          {w.yes}
        </button>
        <button type="button" className={pill(value === 'sbagliata')} onClick={() => onSay('sbagliata')}>
          {w.no}
        </button>
      </span>
    </div>
  )
}
