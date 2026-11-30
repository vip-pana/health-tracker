import { useEffect, useState } from 'react'
import { ExerciseMedia, ExerciseThumb, HowTo } from '@/web/components/ExerciseMedia'
import { IconDumbbell } from '@/web/components/icons'
import { Button } from '@/web/components/ui'
import { buzz } from '@/web/lib/haptics'
import { go as goSound, tick, unlockAudio } from '@/web/lib/sound'
import { t } from '@/web/lib/i18n'
import { drillText, routineTip } from '@/web/lib/training'
import { drillMedia, type Drill, type Routine } from '@/shared/routines'

/*
  Warm-up / cool-down card of the session, made like the exercise cards (since 2026-11-30): the same
  header, each drill with the photos of the movement where the catalog has them (or how to do it, in
  words), the timer where an exercise has its sets. Shows the drills of the day with their time; "Inizia"
  runs them back to back as a guided timer: a "get in position" countdown before each drill (as for
  held exercises), beeps in the last 3 seconds, a long one at each change, "cambia lato" halfway
  through sided drills. The clock follows timestamps, so it stays right when
  the phone locks. Finishing the last drill marks it done; "Salta" just moves on.
*/

const LABELS = { warmup: t.training.warmup, cooldown: t.training.cooldown } as const
const w = t.training.routine

const dur = (x: Drill) => (x.sided ? w.perSide(x.sec / 2) : x.sec >= 120 ? `${Math.round(x.sec / 60)}′` : `${x.sec}″`)
export const routineMinutes = (r: Routine) => Math.max(1, Math.round(r.sec / 60))

// `count`: the get-ready countdown before drill `i`; `go`: the drill itself.
type Run = { i: number; phase: 'count' | 'go'; endAt: number; pausedLeft: number | null }

// Seconds to get in position: before the first drill, and longer between drills (read the next one, move).
const FIRST_COUNT_MS = 3000
const NEXT_COUNT_MS = 5000

export function RoutineCard({
  part,
  routine,
  done,
  readOnly,
  onStart,
  onFinish,
  onSkip,
}: {
  part: 'warmup' | 'cooldown'
  routine: Routine
  done: boolean
  readOnly: boolean
  // "Inizia" tapped (the session clock starts with the warm-up).
  onStart?: () => void
  onFinish: () => void
  onSkip: () => void
}) {
  const [run, setRun] = useState<Run | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  // Every new phase sets the clock too: `now` only ticks while a run is on, so it may be seconds old
  // (since the card appeared) and the first number shown would be off (4 instead of 3, 6 instead of 5).
  const begin = (r: Run) => {
    setNow(Date.now())
    setRun(r)
  }
  useEffect(() => {
    if (!run) return
    const timer = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(timer)
  }, [run])

  const drill = run ? routine.drills[run.i] : undefined
  const left = run ? (run.pausedLeft ?? Math.max(0, Math.ceil((run.endAt - now) / 1000))) : 0
  const counting = run?.phase === 'count'
  // Sided drills: first half on one side, then switch.
  const side = drill?.sided && !counting ? (left > drill.sec / 2 ? 1 : 2) : null

  // When the time is up: the countdown starts the drill; a drill moves to the next countdown (or the end).
  useEffect(() => {
    if (!run || run.pausedLeft !== null || left > 0) return
    if (run.phase === 'count') {
      goSound()
      buzz(300)
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the timer moves on to its next phase when the clock gets there
      begin({ ...run, phase: 'go', endAt: Date.now() + routine.drills[run.i]!.sec * 1000 })
      return
    }
    goSound()
    buzz([200, 100, 200])
    const next = run.i + 1
    if (next >= routine.drills.length) {
      setRun(null)
      onFinish()
    } else begin({ i: next, phase: 'count', endAt: Date.now() + NEXT_COUNT_MS, pausedLeft: null })
    // Only when the countdown reaches zero.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left === 0 && !!run && run.pausedLeft === null, run?.phase])
  useEffect(() => {
    if (!run || run.pausedLeft !== null || left <= 0) return
    // The countdown ticks every second, like the held exercises; a drill only in its last 3.
    if (run.phase === 'count') {
      tick()
      buzz(60)
    } else if (left <= 3) tick()
    // The beep follows the seconds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left])
  useEffect(() => {
    if (side !== 2) return
    goSound()
    buzz(300)
  }, [side])

  const start = (i = 0) => {
    unlockAudio()
    onStart?.()
    begin({ i, phase: 'count', endAt: Date.now() + FIRST_COUNT_MS, pausedLeft: null })
  }
  const pause = () =>
    run && (run.pausedLeft === null ? setRun({ ...run, pausedLeft: left }) : begin({ ...run, endAt: Date.now() + run.pausedLeft * 1000, pausedLeft: null }))
  const skipDrill = () => run && begin({ ...run, endAt: Date.now(), pausedLeft: null })

  if (run && drill) {
    const next = routine.drills[run.i + 1]
    const ending = run.pausedLeft === null && left > 0 && left <= 3 && !counting
    const doneSec = routine.drills.slice(0, run.i).reduce((s, x) => s + x.sec, 0) + (counting ? 0 : drill.sec - left)
    return (
      <div className="flex h-full flex-col gap-3">
        <div>
          <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">
            {LABELS[part]} · {run.i + 1}/{routine.drills.length}
          </p>
          <p className="mt-1 font-display text-4xl leading-[0.95] font-extrabold uppercase">{drillText(drill).name}</p>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-neutral-200">
          <div className="h-full bg-accent-600 transition-[width] duration-200" style={{ width: `${Math.min(1, doneSec / routine.sec) * 100}%` }} />
        </div>
        {/* The movement as on the exercise cards: its photos, or how to do it in words. */}
        {drillMedia(drill.id) ? (
          <>
            <p className="line-clamp-2 text-sm text-neutral-600">{drillText(drill).how}</p>
            <ExerciseMedia media={drillMedia(drill.id)} name={drillText(drill).name} className="min-h-28 flex-1" />
          </>
        ) : (
          <HowTo text={drillText(drill).how} className="flex-1" />
        )}
        <div className="flex flex-col items-center justify-center py-1 text-center">
          {counting ? (
            <>
              <p className="text-[11px] font-bold tracking-wider text-neutral-500 uppercase">
                {drill.sided ? `${t.training.session.inPosition} · ${w.firstSide}` : t.training.session.inPosition}
              </p>
              <p key={left} className="beat font-display text-7xl leading-none font-extrabold text-accent-600 tabular-nums">
                {Math.max(1, left)}
              </p>
            </>
          ) : (
            <>
              {side && <p className="text-[11px] font-bold tracking-wider text-neutral-500 uppercase">{side === 1 ? w.firstSide : w.switchSide}</p>}
              <p
                key={ending ? left : 'run'}
                className={`font-display text-7xl leading-none font-extrabold tabular-nums ${ending ? 'beat text-accent-600' : ''}`}
              >
                {left >= 60 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : left}
              </p>
            </>
          )}
          {run.pausedLeft !== null && <p className="text-xs font-bold tracking-wider text-neutral-500 uppercase">{w.paused}</p>}
        </div>
        <p className="text-xs text-neutral-500">{next ? w.then(drillText(next).name) : part === 'warmup' ? w.thenFirst : w.thenEnd}</p>
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={pause}>
            {run.pausedLeft === null ? w.pause : w.resume}
          </Button>
          <Button variant="secondary" className="flex-1" onClick={skipDrill}>
            {w.next}
          </Button>
        </div>
        <button type="button" className="hit py-1 text-center text-sm text-neutral-600" onClick={() => setRun(null)}>
          {w.stop}
        </button>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col gap-3">
      <div>
        <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">
          {done ? w.done : part === 'warmup' ? w.before : w.after} · ~{routineMinutes(routine)}′ · {w.auto}
        </p>
        <p className="mt-0.5 font-display text-4xl leading-[0.95] font-extrabold uppercase">{LABELS[part]}</p>
      </div>
      <ol className="no-scrollbar min-h-0 flex-1 divide-y divide-neutral-200 overflow-y-auto text-sm">
        {routine.drills.map((x, i) => (
          <li key={x.id}>
            <button type="button" className="flex w-full items-center gap-3 py-2 text-left" onClick={() => setOpen(open === x.id ? null : x.id)}>
              <span className="w-4 shrink-0 text-center text-xs font-bold text-neutral-400 tabular-nums">{i + 1}</span>
              <ExerciseThumb media={drillMedia(x.id)} className="size-10" fallback={<IconDumbbell className="size-5 text-neutral-400" />} />
              <span className="min-w-0 flex-1 font-semibold text-neutral-900">{drillText(x).name}</span>
              <span className="shrink-0 font-display text-lg font-bold text-neutral-900 tabular-nums">{dur(x)}</span>
            </button>
            {open === x.id && <p className="pb-2 pl-[4.25rem] text-xs text-neutral-600">{drillText(x).how}</p>}
          </li>
        ))}
      </ol>
      {routine.tip && <p className="rounded-2xl bg-neutral-100 px-3 py-2 text-xs text-neutral-600">{routineTip(routine.tip)}</p>}
      {!readOnly && (
        <div className="space-y-2">
          <Button className="w-full py-4 text-base" onClick={() => start()}>
            {done ? w.redo : w.start}
          </Button>
          <button type="button" className="hit w-full py-1 text-center text-sm text-neutral-600" onClick={onSkip}>
            {done ? t.common.next : w.skip}
          </button>
        </div>
      )}
    </div>
  )
}
