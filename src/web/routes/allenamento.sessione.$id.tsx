import { intl, t } from '@/web/lib/i18n'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { keepAwake } from '@/web/lib/wake-lock'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ask } from '@/web/components/Confirm'
import { Effort } from '@/web/components/Effort'
import { ExerciseMedia, ExerciseThumb, HowTo } from '@/web/components/ExerciseMedia'
import { MuscleFigures, MuscleMap } from '@/web/components/MuscleMap'
import { ExercisePicker, ExerciseRow } from '@/web/components/ExercisePicker'
import { RoutineCard, routineMinutes } from '@/web/components/RoutineCard'
import type { Routine } from '@/shared/routines'
import { SessionCoach } from '@/web/components/SessionCoach'
import { IconChat, IconDumbbell } from '@/web/components/icons'
import { Sheet } from '@/web/components/Sheet'
import { Button, Loading, Metric, Segmented } from '@/web/components/ui'
import {
  DEFAULT_HOLD_SEC,
  doneResult,
  pace,
  repsForSet,
  schemeText,
  supersetGroups,
  supersetStep,
  warmupLadder,
  withoutIds,
  type ExerciseKind,
  type Level,
} from '@/shared/training'
import { exerciseTips, type ExerciseTips } from '@/shared/exercise-tips'
import { formatDay } from '@/web/lib/diary'
import { numText, parseDecimal } from '@/web/lib/num'
import { Stepper } from '@/web/components/Stepper'
import { go as goSound, isMuted, setMuted, tick, unlockAudio } from '@/web/lib/sound'
import { buzz } from '@/web/lib/haptics'
import { holdOverrun } from '@/web/lib/workout-prefs'
import { cancelTimerPush, enablePush, pushEnabled, pushSupported, scheduleTimerPush } from '@/web/lib/push'
import { useOutbox, useRealId } from '@/web/lib/offline'
import { PendingSync } from '@/web/components/PendingSync'
import { VideoButton } from '@/web/components/VideoAnalysis'
import {
  drillText,
  progressionNote,
  sessionLabel,
  muscleLabel,
  targetLabel,
  useAddSet,
  useBenchAngle,
  useDeleteSession,
  useDeleteSet,
  useBeginSession,
  useFinishSession,
  useRoutineDone,
  useSession,
  useSkip,
  useSwap,
  type Exercise,
  type SessionItem,
  type SessionView,
} from '@/web/lib/training'

const w = t.training.session

export const Route = createFileRoute('/allenamento/sessione/$id')({ component: SessionPage })

/*
  The live session, full screen and story-like: one card per exercise, one thing to do at a time.
  Each card says which set you're on out of how many and logs a set with one big button; the rest
  timer then runs docked under the cards, whichever one is on screen. After the last planned set the
  story moves on by itself to the next exercise, with that exercise's rest still running; going back
  to a finished card still allows an extra set. A last card closes it.
*/

type Rest = { key: string; until: number; total: number }

// The running rest survives the page being closed or reloaded (iOS drops PWAs in background).
const restKey = (sessionId: number) => `ht.rest.${sessionId}`
function loadRest(sessionId: number): Rest | null {
  try {
    const r = JSON.parse(localStorage.getItem(restKey(sessionId)) ?? 'null') as Rest | null
    return r && r.until > Date.now() - 5000 ? r : null
  } catch {
    return null
  }
}
function saveRest(sessionId: number, r: Rest | null) {
  try {
    if (r) localStorage.setItem(restKey(sessionId), JSON.stringify(r))
    else localStorage.removeItem(restKey(sessionId))
  } catch {
    // Storage unavailable: the rest lives in memory only.
  }
}

// Planned sets reached (cardio: one entry logged). Off-plan strength work has no "done".
const isDone = (item: SessionItem) => (item.target?.sets ? item.sets.length >= item.target.sets : item.exercise.kind === 'cardio' && item.sets.length > 0)
const itemKey = (item: SessionItem) => `${item.target?.id ?? 'extra'}-${item.exercise.id}`
// "Salta esercizio" tapped and nothing logged since: a set brings it back to a normal exercise.
// (`skipped` is missing in sessions cached on the phone before it existed.)
const isSkipped = (item: SessionItem, session: { skipped?: number[] }) =>
  !!item.target && !item.sets.length && (session.skipped ?? []).includes(item.target.exerciseId)

function SessionPage() {
  const id = Number(Route.useParams().id)
  const { data, isLoading, error } = useSession(id)
  useFullScreen()
  // Started offline (negative id): once the server has it, the page moves to its real address
  // (same screen, same state: only the id changes).
  const real = useRealId(id)
  const navigate = useNavigate()
  useEffect(() => {
    if (real !== id) void navigate({ to: '/allenamento/sessione/$id', params: { id: String(real) }, replace: true, viewTransition: false })
  }, [id, real, navigate])

  if (isLoading)
    return (
      <div className="flex h-dvh bg-white">
        <Loading />
      </div>
    )
  if (error || !data) return <Shell back>{w.notFound}</Shell>
  return <Story view={data} />
}

function Shell({ back, children }: { back?: boolean; children: ReactNode }) {
  return (
    <div className="flex h-dvh items-center justify-center gap-2 bg-white text-sm text-neutral-500">
      {children}
      {back && (
        <Link to="/allenamento" className="text-accent-700">
          {t.training.backToToday}
        </Link>
      )}
    </div>
  )
}

// The page under the story never scrolls; keep the screen awake while training.
function useFullScreen() {
  useEffect(() => {
    const html = document.documentElement
    const previous = html.style.overflow
    html.style.overflow = 'hidden'
    const sleep = keepAwake()
    return () => {
      html.style.overflow = previous
      sleep()
    }
  }, [])
}

function Story({ view }: { view: SessionView }) {
  const { session, items } = view
  const finished = !!session.finishedAt
  // Exercises added during this visit that have no sets yet.
  const [extra, setExtra] = useState<Exercise[]>([])
  const [rest, setRestState] = useState<Rest | null>(() => (finished ? null : loadRest(session.id)))
  const setRest = (r: Rest | null) => {
    setRestState(r)
    saveRest(session.id, r)
  }
  const [adding, setAdding] = useState(false)
  // The coach over the session: questions on the exercise on screen, swaps for today.
  const [coach, setCoach] = useState(false)
  const shown = new Set(items.map((i) => i.exercise.id))
  const cards: SessionItem[] = [
    ...items,
    ...extra
      .filter((e) => !shown.has(e.id))
      .map((exercise) => ({ exercise, target: null, planned: null, original: null, missing: false, alternatives: [], last: null, suggestion: null, sets: [] })),
  ]
  // Program days open with the warm-up and close with the cool-down, around the exercises.
  const routines = view.routines
  const pre = routines ? 1 : 0
  const cool = routines ? pre + cards.length : -1
  const last = pre + cards.length + (routines ? 1 : 0) // index of the closing card
  const routineDone = useRoutineDone(session.id)
  const remove = useDeleteSession()
  const navigate = useNavigate()
  const { pending } = useOutbox()
  // The card the next set after the rest is on (story index), -1 when none. Found by its program slot
  // too, so swapping that exercise keeps the rest.
  const restCard = rest ? cards.findIndex((c) => itemKey(c) === rest.key || (c.target && rest.key.startsWith(`${c.target.id}-`))) : -1
  const restAt = restCard >= 0 ? pre + restCard : -1
  const restItem = restCard >= 0 ? cards[restCard]! : null
  // What comes after the rest: "Panca piana · Serie 2 di 3" (only the set when that exercise is on screen).
  // The set never breaks across lines.
  const restSet = (
    restItem ? (restItem.target?.sets ? w.setOf(restItem.sets.length + 1, restItem.target.sets) : w.set(restItem.sets.length + 1)) : ''
  ).replaceAll(' ', '\u00a0')
  const restNext = restItem ? `${restItem.exercise.name} · ${restSet}` : ''
  // A program day opens as a preview, clock still: "Inizia" on the warm-up starts both.
  const begin = useBeginSession(session.id)
  const startClock = () => {
    if (!session.startedAt && !begin.isPending) begin.mutate()
  }

  const track = useRef<HTMLDivElement>(null)
  // Open on the warm-up of a fresh session, else on the first exercise still to do, then the
  // cool-down, else the closing card.
  const [start] = useState(() => {
    const todo = cards.findIndex((c) => !isDone(c) && !c.missing && !isSkipped(c, session))
    const fresh = !cards.some((c) => c.sets.length)
    if (finished) return last
    if (routines && fresh && !session.warmupDone) return 0
    if (todo >= 0) return pre + todo
    return routines && !session.cooldownDone ? cool : last
  })
  const [active, setActive] = useState(start)
  // Where "Prossimo esercizio ›" on a finished card leads: the next exercise still to do after
  // this one (wrapping round to any left earlier), then the cool-down if not done, else the end.
  const ahead = (from: number) => {
    const open = cards.map((c, i) => i).filter((i) => !isDone(cards[i]!) && !cards[i]!.missing && !isSkipped(cards[i]!, session))
    const i = open.find((i) => i > from) ?? open.find((i) => i < from)
    if (i !== undefined) return { slide: pre + i, exercise: true }
    return { slide: routines && !session.cooldownDone ? cool : last, exercise: false }
  }
  // Supersets: exercises done alternating set by set, resting only after each round.
  const groups = supersetGroups(cards.map((c) => c.target))
  const supersetOf = (i: number) => {
    const g = groups[i]
    if (!g) return undefined
    const members = Array.from({ length: g[1] - g[0] + 1 }, (_, k) => g[0] + k)
    const afterSet = () => {
      // Sets still to do in each exercise of the superset, counting the one just logged on this card.
      const left = (k: number) =>
        !cards[k]!.missing && !isSkipped(cards[k]!, session) && (cards[k]!.target?.sets ?? 0) - cards[k]!.sets.length - (k === i ? 1 : 0) > 0
      // The rest after a round: the longest the trainer gave the exercises of the superset.
      const sec = Math.max(0, ...members.map((k) => cards[k]!.target?.restSec ?? 0)) || 90
      const rest = (k: number | null) => setRest({ key: k == null ? '' : itemKey(cards[k]!), until: Date.now() + sec * 1000, total: sec })
      const step = supersetStep(members, i, left)
      // Straight on to the partner, no rest; or, the round over, rest and back to the first with sets left.
      if (step.to !== 'done') {
        if (step.to === 'round') rest(step.at)
        go(pre + step.at)
        return true
      }
      // Superset done: rest, then on to what comes after it.
      const next = cards.findIndex((c, k) => k > g[1] && !isDone(c) && !c.missing && !isSkipped(c, session))
      rest(next >= 0 ? next : null)
      go(pre + g[1] + 1)
      return true
    }
    return { partners: members.filter((k) => k !== i).map((k) => cards[k]!.exercise.name), afterSet }
  }
  const onScreen = active >= pre && active < pre + cards.length ? cards[active - pre]!.exercise : null
  const go = (i: number, behavior: ScrollBehavior = 'smooth') => track.current?.scrollTo({ left: i * track.current.clientWidth, behavior })
  useLayoutEffect(() => {
    go(start, 'instant')
  }, [start])

  // A freshly added off-plan exercise: jump to its card once it's rendered (a new object each
  // time, so the same index twice still jumps).
  const [jumpTo, setJumpTo] = useState<{ i: number } | null>(null)
  useEffect(() => {
    if (jumpTo) go(jumpTo.i)
  }, [jumpTo])

  return (
    // Any tap unlocks audio, so the timers can beep later (browsers need a gesture first).
    <div
      data-story
      onPointerDown={unlockAudio}
      className="mx-auto flex h-dvh max-w-xl flex-col bg-white pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <header className="space-y-3 px-4 pb-3">
        <div className="flex items-center gap-3">
          {/* A preview never started leaves nothing behind: closing it drops the session (leave first, then delete). */}
          <Link
            to="/allenamento"
            aria-label={t.common.close}
            onClick={(e) => {
              if (finished || session.startedAt) return
              e.preventDefault()
              void navigate({ to: '/allenamento' }).then(() => remove.mutate(session.id))
            }}
            className="hit flex size-9 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-lg leading-none"
          >
            ✕
          </Link>
          <p className="flex min-w-0 flex-1 items-center gap-1.5 text-xs font-bold tracking-wider uppercase">
            {/* Changes kept on the phone, not sent yet (no connection): the closing card says it in words. */}
            {pending > 0 && <span role="img" aria-label={t.training.offline.pendingShort} className="size-2 shrink-0 rounded-full bg-amber-500" />}
            <span className="truncate">{sessionLabel(session)}</span>
          </p>
          {finished ? (
            <span className="text-xs font-semibold text-neutral-500 capitalize">{formatDay(session.date)}</span>
          ) : (
            <Clock since={session.startedAt} />
          )}
          {!finished && (
            <button
              type="button"
              aria-label={w.coach.open}
              // Outlined: the area's colour is kept for what logs the workout (the main button, the rest).
              className="hit flex size-9 shrink-0 items-center justify-center rounded-full border border-neutral-300 text-neutral-900"
              onClick={() => setCoach(true)}
            >
              <IconChat className="size-5" />
            </button>
          )}
          {!finished && <SoundToggle />}
        </div>
        {/* One segment per exercise, filled by the sets done; the last one is the finish. */}
        <div className="flex gap-1">
          {routines && <RoutineSegment label={t.training.warmup} done={session.warmupDone} active={active === 0} onClick={() => go(0)} />}
          {cards.map((c, i) => (
            <button
              key={itemKey(c)}
              type="button"
              aria-label={c.exercise.name}
              aria-current={pre + i === active ? 'step' : undefined}
              className="hit-y flex-1 py-1"
              onClick={() => go(pre + i)}
            >
              <span
                className={
                  pre + i === active ? 'block h-1.5 overflow-hidden rounded-full bg-neutral-300' : 'block h-1 overflow-hidden rounded-full bg-neutral-200'
                }
              >
                {isSkipped(c, session) ? (
                  // Skipped: striped, neither empty (still to do) nor filled (done).
                  <span className="block h-full stripes" />
                ) : (
                  <span
                    className={c.missing ? 'block h-full bg-neutral-400' : 'block h-full bg-accent-600'}
                    style={{ width: `${c.missing ? 100 : Math.min(1, c.sets.length / (c.target?.sets || (isDone(c) ? 1 : Infinity))) * 100}%` }}
                  />
                )}
              </span>
            </button>
          ))}
          {routines && <RoutineSegment label={t.training.cooldown} done={session.cooldownDone} active={active === cool} onClick={() => go(cool)} />}
          <button type="button" aria-label={w.end} aria-current={last === active ? 'step' : undefined} className="hit-y w-8 py-1" onClick={() => go(last)}>
            <span className={last === active ? 'block h-1.5 rounded-full bg-neutral-300' : 'block h-1 rounded-full bg-neutral-200'}>
              <span className={finished ? 'block h-full rounded-full bg-accent-600' : 'hidden'} />
            </span>
          </button>
        </div>
      </header>

      <div
        ref={track}
        onScroll={(e) => setActive(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
        className="no-scrollbar flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
      >
        {routines && (
          <div className="h-full w-full shrink-0 snap-center snap-always px-4">
            <RoutineSlide
              part="warmup"
              routine={routines.warmup}
              done={session.warmupDone}
              readOnly={finished}
              onStart={startClock}
              onFinish={() => {
                routineDone.mutate({ part: 'warmup', done: true })
                go(1)
              }}
              onSkip={() => go(1)}
              onDoneNext={() => go(ahead(-1).slide)}
              doneNextLast={!ahead(-1).exercise}
            />
          </div>
        )}
        {cards.map((item, i) => (
          <div key={itemKey(item)} className="h-full w-full shrink-0 snap-center snap-always px-4">
            <ExerciseCard
              sessionId={session.id}
              item={item}
              index={i}
              count={cards.length}
              cardio={view.cardio}
              readOnly={finished}
              skipped={isSkipped(item, session)}
              resting={!!rest}
              onRest={(sec) => setRest({ key: itemKey(item), until: Date.now() + sec * 1000, total: sec })}
              onNext={() => go(pre + i + 1)}
              onDoneNext={() => go(ahead(i).slide)}
              doneNextLast={!ahead(i).exercise}
              // Last planned set done: on to the next exercise, resting there before its first set.
              onComplete={(sec) => {
                // The rest is this exercise's, whatever comes next (the next exercise still to do, if any).
                const next = ahead(i)
                const key = next.exercise ? itemKey(cards[next.slide - pre]!) : ''
                setRest(sec > 0 ? { key, until: Date.now() + sec * 1000, total: sec } : null)
                go(pre + i + 1)
              }}
              superset={supersetOf(i)}
              startedAt={session.startedAt}
              onAskCoach={() => setCoach(true)}
            />
          </div>
        ))}
        {routines && (
          <div className="h-full w-full shrink-0 snap-center snap-always px-4">
            <RoutineSlide
              part="cooldown"
              routine={routines.cooldown}
              done={session.cooldownDone}
              readOnly={finished}
              onFinish={() => {
                routineDone.mutate({ part: 'cooldown', done: true })
                go(last)
              }}
              onSkip={() => go(last)}
              onDoneNext={() => go(last)}
              doneNextLast
            />
          </div>
        )}
        <div className="h-full w-full shrink-0 snap-center snap-always px-4">
          <FinishCard view={view} cards={cards} onAdd={() => setAdding(true)} />
        </div>
      </div>

      {/* The rest belongs to the session, not to a card: it stays under every card you look at, and a tap
          on what comes next goes back to it. */}
      {rest && !finished && (
        <div className="px-4 pt-3">
          <RestTimer
            until={rest.until}
            total={rest.total}
            next={restNext}
            label={restAt === active ? restSet : restNext}
            onOpen={restAt >= 0 && restAt !== active ? () => go(restAt) : undefined}
            onDone={() => setRest(null)}
            onExtend={() => setRest({ ...rest, until: rest.until + 15000, total: rest.total + 15 })}
          />
        </div>
      )}

      {coach &&
        (session.id > 0 ? (
          <SessionCoach sessionId={session.id} exercise={onScreen && { id: onScreen.id, name: onScreen.name }} onClose={() => setCoach(false)} />
        ) : (
          // Started offline and not on the server yet: the coach has nothing to read.
          <Sheet title={w.coach.title} onClose={() => setCoach(false)}>
            <p>{t.training.offline.coachOffline}</p>
          </Sheet>
        ))}
      {adding && (
        <Sheet title={w.offPlan} onClose={() => setAdding(false)}>
          <ExercisePicker
            placeholder={t.training.searchExercise}
            onPick={(e) => {
              setAdding(false)
              const at = cards.findIndex((c) => c.exercise.id === e.id)
              if (at < 0) setExtra((x) => [...x, e])
              setJumpTo({ i: pre + (at < 0 ? cards.length : at) })
            }}
          />
        </Sheet>
      )}
    </div>
  )
}

/*
  The warm-up / cool-down slide: once done it looks like a finished exercise (DoneCard: the area's colour,
  a ticked row per drill, the way on); "▶ Rifai" brings back the card with its timer.
*/
function RoutineSlide({ onDoneNext, doneNextLast, ...props }: Parameters<typeof RoutineCard>[0] & { onDoneNext: () => void; doneNextLast: boolean }) {
  const [redo, setRedo] = useState(false)
  if (props.done && !redo)
    return (
      <RoutineDone part={props.part} routine={props.routine} readOnly={props.readOnly} last={doneNextLast} onNext={onDoneNext} onRedo={() => setRedo(true)} />
    )
  return (
    <Card>
      <RoutineCard
        {...props}
        onFinish={() => {
          setRedo(false)
          props.onFinish()
        }}
      />
    </Card>
  )
}

const drillTime = (d: Routine['drills'][number]) =>
  d.sided ? t.training.routine.perSide(d.sec / 2) : d.sec >= 120 ? `${Math.round(d.sec / 60)}′` : `${d.sec}″`

function RoutineDone({
  part,
  routine,
  readOnly,
  last,
  onNext,
  onRedo,
}: {
  part: 'warmup' | 'cooldown'
  routine: Routine
  readOnly: boolean
  last: boolean
  onNext: () => void
  onRedo: () => void
}) {
  return (
    <div className="no-scrollbar flex h-full flex-col gap-3 overflow-y-auto rounded-3xl bg-accent-500 p-5 text-white [@media(max-height:720px)]:gap-2 [@media(max-height:720px)]:p-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-[11px] font-bold tracking-wider text-black/65 uppercase">
            {part === 'warmup' ? t.training.routine.before : t.training.routine.after} · {w.done.label}
          </p>
          <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-black text-lg font-black text-accent-500">
            ✓
          </span>
        </div>
        <p className="mt-0.5 font-display text-4xl leading-[0.95] font-extrabold uppercase">{part === 'warmup' ? t.training.warmup : t.training.cooldown}</p>
      </div>
      <div className="flex min-h-0 flex-1 flex-col justify-center gap-1.5">
        <ol className="no-scrollbar min-h-0 space-y-1.5 overflow-y-auto">
          {routine.drills.map((d) => (
            <li key={d.id} className="flex items-center gap-3 rounded-2xl bg-black/10 px-3 py-2">
              <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-black text-xs font-black text-accent-500">
                ✓
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{drillText(d).name}</span>
              <span className="shrink-0 font-display text-xl leading-none font-extrabold tabular-nums">{drillTime(d)}</span>
            </li>
          ))}
        </ol>
        <p className="px-1 pt-1 text-xs font-semibold text-black/65">{w.done.routineTotal(routineMinutes(routine), routine.drills.length)}</p>
      </div>
      <button type="button" onClick={onNext} className="w-full rounded-full bg-black py-4 text-base font-bold tracking-wide text-accent-500 uppercase">
        {last ? w.done.finish : w.done.firstExercise}
      </button>
      {!readOnly && (
        <button type="button" onClick={onRedo} className="hit w-full py-1 text-center text-sm font-semibold text-black/65">
          {t.training.routine.redo}
        </button>
      )}
    </div>
  )
}

// Warm-up / cool-down in the progress bar: a short segment, full once done.
function RoutineSegment({ label, done, active, onClick }: { label: string; done: boolean; active: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} aria-current={active ? 'step' : undefined} className="hit-y w-8 py-1" onClick={onClick}>
      <span className={active ? 'block h-1.5 overflow-hidden rounded-full bg-neutral-300' : 'block h-1 overflow-hidden rounded-full bg-neutral-200'}>
        <span className={done ? 'block h-full rounded-full bg-accent-600' : 'hidden'} />
      </span>
    </button>
  )
}

function SoundToggle() {
  const [muted, setState] = useState(isMuted)
  return (
    <button
      type="button"
      aria-label={muted ? w.soundOn : w.soundOff}
      className={
        muted
          ? 'hit flex size-9 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-500'
          : 'hit flex size-9 shrink-0 items-center justify-center rounded-full bg-neutral-100'
      }
      onClick={() => {
        setMuted(!muted)
        setState(!muted)
      }}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M11 5 6 9H2v6h4l5 4z" />
        {muted ? <path d="m22 9-6 6M16 9l6 6" /> : <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />}
      </svg>
    </button>
  )
}

// The current time, refreshed every `ms`: every card is mounted when the session opens, so a time
// read once at mount would be the opening time, not now.
function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(timer)
  }, [ms])
  return now
}

// Not started yet (a program day in preview): a still 0:00, dimmed.
function Clock({ since, className = 'text-xl' }: { since: string | null; className?: string }) {
  const now = useNow(1000)
  const sec = since ? Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000)) : 0
  const h = Math.floor(sec / 3600)
  const mm = String(Math.floor((sec % 3600) / 60)).padStart(h ? 2 : 1, '0')
  return (
    <span className={`font-display leading-none font-extrabold tabular-nums ${className} ${since ? '' : 'text-neutral-500'}`}>
      {h ? `${h}:` : ''}
      {mm}:{String(sec % 60).padStart(2, '0')}
    </span>
  )
}

// Reps and kg take the same room as a summary and while being edited.
const INPUTS_H = 'h-[4.625rem]'

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="no-scrollbar flex h-full flex-col gap-3 overflow-y-auto rounded-3xl bg-neutral-50 p-5 [@media(max-height:720px)]:gap-2 [@media(max-height:720px)]:p-4">
      {children}
    </div>
  )
}

function ExerciseCard({
  sessionId,
  item,
  index,
  count,
  cardio,
  readOnly,
  skipped,
  resting,
  onRest,
  onNext,
  onDoneNext,
  doneNextLast,
  onComplete,
  superset,
  startedAt,
  onAskCoach,
}: {
  // In a superset: the other exercises of it, and what happens after a set (the session moves on to
  // the partner, or rests after the round). Returns false to leave it to the card.
  superset?: { partners: string[]; afterSet: () => boolean }
  startedAt: string | null
  onAskCoach: () => void
  sessionId: number
  item: SessionItem
  index: number
  count: number
  cardio: SessionView['cardio']
  readOnly: boolean
  skipped: boolean
  // A rest is running (shown under the cards): no set can start until it ends or is skipped.
  resting: boolean
  onRest: (sec: number) => void
  onNext: () => void
  onDoneNext: () => void
  doneNextLast: boolean
  onComplete: (restSec: number) => void
}) {
  const { exercise, target, suggestion, sets, original, missing } = item
  const add = useAddSet(sessionId)
  const remove = useDeleteSet(sessionId)
  const skip = useSkip(sessionId)
  const [swapping, setSwapping] = useState(false)
  const [explain, setExplain] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  // The program's note for this exercise: two lines, a tap shows it all.
  const [noteOpen, setNoteOpen] = useState(false)
  const note = withoutIds(target?.notes ?? null)
  const tips = exerciseTips(exercise.name)
  // After the planned sets the card rests on "basta così"; this reopens the inputs for one more.
  const [more, setMore] = useState(false)
  const isCardio = exercise.kind === 'cardio'
  const planned = target?.sets ?? null
  const done = isDone(item)
  const prev = sets.at(-1)
  // Prefill: today's previous set, else the progression suggestion, else the target.
  // Held positions: `reps` is the seconds to hold, from the suggestion (not from the last hold).
  const timed = exercise.timed && !isCardio
  // A pyramid ("12-10-8"): each set starts from its own reps and from its own load of last time.
  const pyramid = !timed && !isCardio && !!target?.repsBySet && target.repsBySet.length >= 2
  const pyramidReps = (k: number) => String(repsForSet(target!, k) ?? '')
  const pyramidLoad = (k: number) => numText(suggestion?.loadsBySet?.[k - 1] ?? sets.at(-1)?.loadKg ?? suggestion?.loadKg ?? target?.targetLoadKg)
  const [reps, setReps] = useState(
    pyramid
      ? pyramidReps(sets.length + 1)
      : String(
          timed ? (suggestion?.reps ?? target?.repsMax ?? DEFAULT_HOLD_SEC) : (prev?.reps ?? suggestion?.reps ?? target?.repsMax ?? target?.repsMin ?? ''),
        ),
  )
  const [load, setLoad] = useState(pyramid ? pyramidLoad(sets.length + 1) : numText(prev?.loadKg ?? suggestion?.loadKg ?? target?.targetLoadKg))
  // The next set of a pyramid has other numbers: they come in when a set is logged (or deleted).
  const [setsSeen, setSetsSeen] = useState(sets.length)
  if (pyramid && setsSeen !== sets.length) {
    setSetsSeen(sets.length)
    setReps(pyramidReps(sets.length + 1))
    setLoad(pyramidLoad(sets.length + 1))
  }
  const [minutes, setMinutes] = useState(String(target?.durationMin ?? ''))
  const [km, setKm] = useState(numText(target?.distanceKm))
  const [hr, setHr] = useState('')
  // Cardio: the run timer is going (or paused); saving waits for its "Fine".
  const runKey = `ht.run.${sessionId}.${itemKey(item)}`
  const [running, setRunning] = useState(() => {
    const run = isCardio ? loadRun(runKey) : null
    return !!run && !run.ended
  })
  // Weights can't be logged without the kg: the set waits until the load is picked.
  const needsLoad = exercise.kind === 'pesi'
  const loadMissing = needsLoad && !parseDecimal(load)
  // Reps and load are shown as a summary; the steppers open on "Modifica", or by themselves when something is
  // still to fill in. Once open they stay open until "Fatto" or the set is logged: closing them as soon as a
  // value arrived swapped the inputs for the summary under the finger, at the first digit or the first "+".
  const [editing, setEditing] = useState(() => !reps || loadMissing)

  const log = (heldSec?: number) => {
    const json = isCardio
      ? // A run with no planned time: the minutes default to the time since the session started.
        { exerciseId: exercise.id, durationMin: parseDecimal(minutes) ?? elapsedSince(startedAt), distanceKm: parseDecimal(km), avgHr: parseDecimal(hr) }
      : timed
        ? { exerciseId: exercise.id, reps: heldSec ?? null, loadKg: null }
        : { exerciseId: exercise.id, reps: parseDecimal(reps), loadKg: parseDecimal(load) }
    // The program slot the set counts for (also when another exercise replaces it).
    add.mutate({ ...json, plannedExerciseId: target?.exerciseId ?? 0 } as Parameters<typeof add.mutate>[0], {
      onSuccess: () => {
        // The run is in the set now: its finished timer goes away with it.
        if (isCardio) saveRun(runKey, null)
        setMore(false)
        setEditing(false)
        // A superset alternates its exercises set by set: the session decides where to go (an extra set stays here).
        if (!isCardio && !more && superset?.afterSet()) return
        const nowDone = planned ? sets.length + 1 >= planned : isCardio
        // Between sets: rest here. After the last planned one (not an extra set): straight to the
        // next exercise, resting before it.
        if (nowDone && !more && sets.length + 1 === (planned ?? 1)) onComplete(isCardio ? 0 : (target?.restSec ?? 90))
        else if (!isCardio && !nowDone) onRest(target?.restSec ?? 90)
      },
    })
  }

  const n = sets.length + 1
  const setLabel = isCardio ? t.common.save : planned && n <= planned ? w.setOfDone(n, planned) : w.setDone(n)
  const showInputs = !readOnly && (!done || more)

  // Done (and not reopened for an extra set): the card turns into its result.
  if (done && !more && sets.length)
    return <DoneCard item={item} index={index} count={count} readOnly={readOnly} last={doneNextLast} onNext={onDoneNext} onMore={() => setMore(true)} />
  // Skipped: the card says so, and can still be done.
  if (skipped && target)
    return (
      <SkippedCard
        item={item}
        index={index}
        count={count}
        readOnly={readOnly}
        last={doneNextLast}
        onNext={onDoneNext}
        onUndo={() => skip.mutate({ plannedExerciseId: target.exerciseId, skipped: false })}
      />
    )

  // The sheet holds the cue, the steps and the mistakes (catalog exercises); it opens from the cue ("Da
  // ricordare", on the photo or under the name), the one way in. The muscles are on the card.
  const infoIcon = (
    <span aria-hidden className="flex size-3.5 items-center justify-center rounded-full border border-current text-[9px] font-bold">
      i
    </span>
  )

  return (
    <Card>
      {/* Compact header: every line it saves goes to the photos. */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-[11px] font-bold tracking-wider text-neutral-500 uppercase">{w.exerciseOf(index + 1, count)}</p>
          <div className="flex shrink-0 gap-1.5">
            {!readOnly && !isCardio && <VideoButton sessionId={sessionId} exercise={exercise} />}
            {!readOnly && target && (
              <button
                type="button"
                className="hit rounded-full bg-neutral-100 px-3 py-1.5 text-xs font-semibold text-neutral-600"
                onClick={() => setSwapping(true)}
              >
                ⇄ {w.swap}
              </button>
            )}
          </div>
        </div>
        <p className="mt-0.5 line-clamp-2 font-display text-4xl leading-[0.95] font-extrabold uppercase">{exercise.name}</p>
        {original && <p className="truncate text-xs text-accent-700">{t.training.instead(original.name)}</p>}
        {superset && <p className="truncate text-xs font-bold text-accent-700">{w.supersetWith(superset.partners)}</p>}
      </div>

      {missing && <p className="rounded-2xl bg-amber-500/10 px-3 py-2 text-xs text-amber-600">{w.missing}</p>}

      {/* Only what changes how this exercise is done today; the numbers live by the inputs below. */}
      {(exercise.benchAngle != null ||
        note ||
        (tips && !exercise.media) ||
        (!readOnly && !done && !sets.length && !isCardio && !timed && !!target?.warmupSets) ||
        (isCardio && !readOnly && cardio.lastWeekKm > 0)) && (
        <div className="space-y-0.5 text-sm">
          {exercise.benchAngle != null && <BenchAngle exerciseId={exercise.id} deg={exercise.benchAngle} readOnly={readOnly} />}
          {note && (
            <button
              type="button"
              onClick={() => setNoteOpen((o) => !o)}
              className={`block w-full text-left text-xs text-neutral-500 ${noteOpen ? '' : 'line-clamp-2'}`}
            >
              {note}
            </button>
          )}
          {!readOnly && !done && !sets.length && !isCardio && !timed && !!target?.warmupSets && (
            <WarmupSets count={target.warmupSets} workLoad={parseDecimal(load)} />
          )}
          {/* No photos to write it on: the cue as a line, a tap opens everything about the movement. */}
          {tips && !exercise.media && (
            <button type="button" onClick={() => setInfoOpen(true)} className="hit flex w-full min-w-0 items-center gap-1.5 text-left text-xs">
              <span className="shrink-0 font-bold tracking-wider text-neutral-500 uppercase">{w.tipsCue}</span>
              <span className="truncate text-neutral-800">{tips.cue}</span>
              <span aria-hidden className="shrink-0 text-neutral-500">
                ›
              </span>
            </button>
          )}
          {isCardio && !readOnly && cardio.lastWeekKm > 0 && <p className="text-xs text-neutral-500">{w.weekCap(cardio.lastWeekKm, cardio.weekCapKm)}</p>}
        </div>
      )}

      {/* The movement takes the free room between the info and the inputs: photos (or how to do it, in
          words) with the cue written on them, and on a second page the muscles it works. */}
      <ExerciseVisual exercise={exercise} tips={tips} onInfo={() => setInfoOpen(true)} />

      <div className="space-y-3 [@media(max-height:720px)]:space-y-2">
        <SetTrack
          item={item}
          current={showInputs ? sets.length : null}
          onDelete={readOnly ? undefined : (setId, i) => ask(w.deleteSet(i + 1)).then((ok) => void (ok && remove.mutate(setId)))}
        />
        {showInputs && timed && !resting && (
          <Hold
            seconds={parseDecimal(reps) ?? DEFAULT_HOLD_SEC}
            onSeconds={(s) => setReps(String(s))}
            set={planned && !done ? w.setOf(n, planned) : w.set(n)}
            extra={done}
            pending={add.isPending}
            sided={exercise.sided}
            onStop={log}
          />
        )}
        {showInputs &&
          !timed &&
          (isCardio ? (
            <>
              {(!resting || running) && (
                <RunTimer storageKey={runKey} goalMin={target?.durationMin ?? null} onRunning={setRunning} onStop={(min) => setMinutes(String(min))} />
              )}
              {!running && (
                <div className="grid grid-cols-3 gap-2">
                  <NumberField label={w.minutes} value={minutes} onChange={setMinutes} placeholder={String(elapsedSince(startedAt))} />
                  <NumberField label={w.km} value={km} onChange={setKm} />
                  <NumberField label={w.avgHr} value={hr} onChange={setHr} numeric />
                </div>
              )}
            </>
          ) : editing || !reps || loadMissing ? (
            // Editing (or nothing to suggest, or weights with no kg yet): reps first, the load beside it,
            // and ✓ to close. Same height as the summary, so nothing on the card moves when switching.
            <div className={`grid ${INPUTS_H} gap-2 ${reps && !loadMissing ? 'grid-cols-[1fr_1fr_auto]' : 'grid-cols-2'}`}>
              <Stepper label={w.reps} value={reps} onChange={setReps} step={1} small className="flex flex-col justify-center" />
              <Stepper
                label={needsLoad ? w.kg : w.kgExtra}
                value={load}
                onChange={setLoad}
                step={needsLoad ? 2.5 : 1}
                // From empty, the first "+" goes to the empty barbell rather than 2.5 kg.
                first={exercise.equipment.includes('bilanciere') ? 20 : undefined}
                highlight={loadMissing}
                small
                className="flex flex-col justify-center"
              />
              {reps && !loadMissing && (
                <button
                  type="button"
                  aria-label={t.common.done}
                  className="w-11 rounded-2xl bg-neutral-100 text-lg font-bold text-neutral-900"
                  onClick={() => setEditing(false)}
                >
                  ✓
                </button>
              )}
            </div>
          ) : (
            // What to do, at a glance; changing it is one tap away, never in the way.
            <button
              type="button"
              onClick={() => setEditing(true)}
              className={`flex ${INPUTS_H} w-full items-center gap-3 rounded-2xl bg-neutral-100 px-4 text-left`}
            >
              <span className="flex min-w-0 flex-1 items-baseline gap-1.5 tabular-nums">
                <span className="font-display text-5xl leading-none font-extrabold">{reps}</span>
                <span className="text-sm font-semibold text-neutral-500">
                  {w.repsShort}
                  {exercise.sided && parseDecimal(reps) ? ` · ${w.perSide(Math.ceil(parseDecimal(reps)! / 2))}` : ''}
                </span>
                {parseDecimal(load) ? (
                  <>
                    <span className="px-1 text-neutral-400">·</span>
                    <span className="font-display text-3xl leading-none font-extrabold">{load}</span>
                    <span className="text-sm font-semibold text-neutral-500">kg</span>
                  </>
                ) : null}
              </span>
              <span className="shrink-0 text-xs font-semibold text-neutral-500">{t.common.edit}</span>
            </button>
          ))}
        {/* The prescription in brief (a tap explains it), then how to progress. Last time is in the set boxes. */}
        {target && showInputs && (
          <div className="space-y-0.5 text-center text-xs text-neutral-500">
            <button type="button" onClick={() => setExplain(true)} className="hit inline-flex max-w-full items-center gap-1.5 font-semibold">
              <span className="truncate">{goalLabel(target, exercise)}</span>
              <span aria-label={w.whatMeans} className="shrink-0">
                {infoIcon}
              </span>
            </button>
            {/* Weights with no kg yet: what is missing instead (the kg stepper is ringed). */}
            {loadMissing ? (
              <p className="font-semibold text-accent-700">{w.pickLoadHint}</p>
            ) : (
              suggestion && !done && <p className="line-clamp-2 text-balance">{progressionNote(suggestion.note)}</p>
            )}
          </div>
        )}
        {add.error && <p className="text-sm text-red-600">{add.error.message}</p>}

        {/* Resting: the rest timer under the cards takes the place of these buttons, so the sets can't be
            tapped one after another; "Salta" on the timer ends it. */}
        {!readOnly && !resting && (
          <>
            {showInputs ? (
              !timed &&
              !running && (
                <Button className="w-full py-4 text-base" disabled={add.isPending || loadMissing} onClick={() => log()}>
                  {loadMissing ? w.pickLoad : `${setLabel} ✓`}
                </Button>
              )
            ) : (
              <Button className="w-full py-4 text-base" onClick={onNext}>
                {index + 1 < count ? w.nextExercise : w.closeWorkout}
              </Button>
            )}
            {done && !more && !isCardio ? (
              <button type="button" className="hit w-full py-1 text-center text-sm text-neutral-600" onClick={() => setMore(true)}>
                {w.extraSet}
              </button>
            ) : (
              (!done || more) && (
                <button
                  type="button"
                  className="hit w-full py-1 text-center text-sm text-neutral-600"
                  onClick={() => {
                    if (more) return setMore(false)
                    // Skipped before a single set: the card stays marked as skipped (a set later undoes it).
                    if (target && planned && !missing && !sets.length) skip.mutate({ plannedExerciseId: target.exerciseId, skipped: true })
                    onNext()
                  }}
                >
                  {more ? w.enough : missing || !planned ? w.nextExercise : w.skipExercise}
                </button>
              )
            )}
          </>
        )}
      </div>

      {swapping && target && (
        <SwapSheet
          sessionId={sessionId}
          item={item}
          onClose={() => setSwapping(false)}
          onAskCoach={() => {
            setSwapping(false)
            onAskCoach()
          }}
        />
      )}
      {explain && target && <PrescriptionSheet item={item} onClose={() => setExplain(false)} />}
      {infoOpen && tips && <InfoSheet name={exercise.name} tips={tips} onClose={() => setInfoOpen(false)} />}
    </Card>
  )
}

/*
  The exercise's picture box: the movement (photos, or how to do it in words) with the muscles it works
  as a small figure in a corner and the cue at the bottom (a tap opens how to do it). A tap on the figure
  turns the box into the muscles in large with their names (same size: nothing on the card moves), with
  the photo in small in the same corner; a tap on it, or anywhere, turns it back. A tap on the photos
  still pauses them. Every card starts on the photos; with no photos and no words the box shows the muscles.
*/
function ExerciseVisual({ exercise, tips, onInfo }: { exercise: SessionItem['exercise']; tips: ExerciseTips | null; onInfo: () => void }) {
  const [big, setBig] = useState(false)
  const muscles = exercise.muscles
  const move = exercise.media || exercise.notes
  // Over photos: dark glass and real white (fixed colours, the photo is the background).
  const glass = 'bg-[#000]/55 text-[#fff]'
  const mini = (corner: string) =>
    muscles.length > 0 && (
      <button
        type="button"
        aria-label={w.showMuscles(muscles.map(muscleLabel).join(', '))}
        onClick={() => setBig(true)}
        className={`absolute top-2 z-10 rounded-xl bg-[#000]/60 px-2 py-1.5 ${corner}`}
      >
        <MuscleFigures muscles={muscles} className="h-[62px] short:h-[46px] [@container(max-height:170px)]:h-[40px]" />
      </button>
    )

  if (!move && !muscles.length) return <div className="flex-1" />
  if (big || !move)
    return (
      <div
        onClick={move ? () => setBig(false) : undefined}
        className={`relative min-h-32 flex-1 overflow-hidden rounded-2xl bg-neutral-100 px-3 pb-2 ${exercise.media ? 'pt-3' : 'pt-12'}`}
      >
        {/* Back to the movement: its photo in small, mirroring the small figure on the photo. */}
        {exercise.media ? (
          <button
            type="button"
            aria-label={w.showPhoto}
            onClick={() => setBig(false)}
            className="absolute top-2 left-2 z-10 overflow-hidden rounded-xl bg-[#000]/60 p-1"
          >
            <ExerciseThumb media={exercise.media} className="h-[40px] w-[53px] rounded-lg" />
          </button>
        ) : (
          move && (
            <button type="button" onClick={() => setBig(false)} className={`absolute top-2 left-2 z-10 rounded-full px-3 py-2 text-xs font-semibold ${glass}`}>
              ‹ {w.howTo}
            </button>
          )
        )}
        <MuscleMap muscles={muscles} className="h-full" figuresClassName="px-14" />
      </div>
    )
  if (exercise.media)
    return (
      <ExerciseMedia
        media={exercise.media}
        name={exercise.name}
        className="[container-type:size] min-h-32 flex-1"
        overlay={
          (muscles.length > 0 || tips) && (
            <>
              {mini('left-2')}
              {tips && (
                <button
                  type="button"
                  onClick={onInfo}
                  className="absolute inset-x-0 bottom-0 z-10 flex items-end gap-2 bg-gradient-to-t from-[#000]/85 to-transparent px-3 pt-10 pb-3 text-left text-[#fff]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[10px] font-bold tracking-wider uppercase opacity-70">{w.tipsCue}</span>
                    <span className="line-clamp-2 text-sm leading-snug font-medium [@container(max-height:150px)]:line-clamp-1">{tips.cue}</span>
                  </span>
                  <span aria-hidden className="shrink-0 text-lg leading-none opacity-80">
                    ›
                  </span>
                </button>
              )}
            </>
          )
        }
      />
    )
  // No photos: how to do it, in words, with the figure at the top right (its title is at the top left).
  return (
    <div className="relative flex min-h-32 flex-1 flex-col">
      {mini('right-2')}
      <HowTo text={exercise.notes!} className="flex-1" />
    </div>
  )
}

// Incline bench: the back rest angle, tap to set it to your bench (saved on the exercise).
const BENCH_ANGLES = [15, 30, 45, 60]
function BenchAngle({ exerciseId, deg, readOnly }: { exerciseId: number; deg: number; readOnly: boolean }) {
  const [open, setOpen] = useState(false)
  const save = useBenchAngle(exerciseId)
  if (readOnly) return <p className="text-xs font-semibold text-neutral-600">{w.benchAt(deg)}</p>
  return (
    <>
      <button type="button" className="flex items-center gap-1.5 text-xs font-semibold text-neutral-600" onClick={() => setOpen(true)}>
        {w.benchAt(deg)}
        <span className="text-accent-700">{t.common.edit}</span>
      </button>
      {open && (
        <Sheet title={w.benchAngle} onClose={() => setOpen(false)}>
          <div className="space-y-3">
            <Segmented
              value={String(deg)}
              options={[...new Set([...BENCH_ANGLES, deg])].sort((a, b) => a - b).map((d) => ({ value: String(d), label: `${d}°` }))}
              onChange={(v) =>
                save.mutateAsync(Number(v)).then(
                  () => setOpen(false),
                  () => {},
                )
              }
            />
            <p className="text-sm text-neutral-500">{w.benchHint}</p>
            {save.error && <p className="text-sm text-red-600">{save.error.message}</p>}
          </div>
        </Sheet>
      )}
    </>
  )
}

// One set in words: "10 × 40 kg", "45 s", "12 rip.".
function setText(s: { reps: number | null; loadKg: number | null }, exercise: SessionItem['exercise'], i: number) {
  if (exercise.timed) return `${s.reps ?? '?'} s`
  const kg = s.loadKg ? ` × ${numText(s.loadKg)} kg` : ''
  if (s.reps == null) return `${w.set(i + 1)}${kg}`
  return `${s.reps}${kg || ` ${w.repsShort}`}`
}

// The prescription without what the card already shows (the sets are the boxes, the load is the big
// number): "8–10 rip · rec 120″". Cardio keeps all of it.
function goalLabel(target: NonNullable<SessionItem['target']>, exercise: SessionItem['exercise']) {
  if (exercise.kind === 'cardio') return targetLabel({ ...target, exercise })
  const T = t.training.target
  const pyramid = target.repsBySet && target.repsBySet.length >= 2 ? schemeText(target.repsBySet) : null
  const reps =
    pyramid ??
    (target.repsMin && target.repsMax && target.repsMin !== target.repsMax ? `${target.repsMin}–${target.repsMax}` : (target.repsMax ?? target.repsMin))
  return [
    reps != null && w.goalReps(reps, !!exercise.timed),
    exercise.sided && reps != null && T.halfPerSideShort,
    target.targetRpe && `RPE ${target.targetRpe}`,
    target.restSec && `${T.rest} ${target.restSec}″`,
  ]
    .filter(Boolean)
    .join(' · ')
}

// One set on two lines for the set boxes, with units: ["10 rip.", "40 kg"]; ["45 s"]; ["12 rip."].
function setLines(s: { reps: number | null; loadKg: number | null }, exercise: SessionItem['exercise'], i: number): [string, string | null] {
  if (exercise.timed) return [`${s.reps ?? '?'} s`, null]
  const kg = s.loadKg ? `${numText(s.loadKg)} kg` : null
  return [s.reps == null ? w.set(i + 1) : `${s.reps} ${w.repsShort}`, kg]
}

// A set better than the same one last time: more reps at no less load, or more load at no fewer reps
// (held positions: more seconds).
function beat(s: { reps: number | null; loadKg: number | null }, last: { reps: number | null; loadKg: number | null } | null) {
  if (!last || s.reps == null || last.reps == null) return false
  const load = s.loadKg ?? 0
  const lastLoad = last.loadKg ?? 0
  return (s.reps > last.reps && load >= lastLoad) || (load > lastLoad && s.reps >= last.reps)
}

/*
  The sets of an exercise as one row of boxes: the done ones say what was lifted (a tap deletes), the one
  to do now is outlined, the rest are numbered. Under the ones still to do, what that set was last time ("era 9 rip." and "40 kg" on the
  current one), and a done set that beat it gets a ↑. It replaces the dots, the "1/4" and the chips of the done
  sets. Cardio, and exercises without a planned number of sets, list the logged sets as chips.
*/
function SetTrack({ item, current, onDelete }: { item: SessionItem; current: number | null; onDelete?: (setId: number, i: number) => void }) {
  const { sets, exercise, target } = item
  const isCardio = exercise.kind === 'cardio'
  const planned = isCardio ? 0 : (target?.sets ?? 0)
  if (!planned) {
    if (!sets.length) return null
    return (
      <div className="-mx-1 no-scrollbar flex gap-1.5 overflow-x-auto px-1">
        {sets.map((s, i) => (
          <button
            key={s.id}
            type="button"
            disabled={!onDelete}
            onClick={() => onDelete?.(s.id, i)}
            className="shrink-0 rounded-full bg-neutral-100 px-3 py-1.5 text-xs font-semibold tabular-nums"
          >
            {isCardio
              ? [
                  s.durationMin && `${s.durationMin}′`,
                  s.distanceKm && `${s.distanceKm} km`,
                  s.distanceKm && s.durationMin && pace(s.distanceKm, s.durationMin),
                  s.avgHr && `${s.avgHr} bpm`,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : setText(s, exercise, i)}
          </button>
        ))}
      </div>
    )
  }
  // An extra set past the planned ones gets its own box while it is the one to do.
  const count = Math.max(planned, sets.length + (current != null && current >= planned ? 1 : 0))
  const box =
    'flex min-h-11 min-w-16 flex-1 flex-col items-center justify-center rounded-xl px-1.5 py-1.5 text-xs leading-tight font-semibold whitespace-nowrap tabular-nums'
  // The same set last time: the number to beat, in sight during the set.
  const before = (i: number) => {
    const l = item.last?.sets[i]
    return l && (l.reps != null || l.loadKg != null) ? l : null
  }
  return (
    <div role="group" aria-label={w.setsOf(Math.min(sets.length, planned), planned)} className="-mx-1 no-scrollbar flex gap-1.5 overflow-x-auto px-1">
      {Array.from({ length: count }, (_, i) => {
        const s = sets[i]
        if (s)
          return (
            <button
              key={s.id}
              type="button"
              disabled={!onDelete}
              onClick={() => onDelete?.(s.id, i)}
              className={`${box} bg-neutral-100 text-neutral-900 ${i >= planned ? 'ring-1 ring-neutral-300 ring-inset' : ''}`}
            >
              <span>
                {setLines(s, exercise, i)[0]}
                {beat(s, before(i)) && (
                  <span aria-label={w.beatLast} className="ml-0.5 text-accent-700">
                    ↑
                  </span>
                )}
              </span>
              {setLines(s, exercise, i)[1] && <span>{setLines(s, exercise, i)[1]}</span>}
            </button>
          )
        const last = before(i)
        const lastLines = last && setLines(last, exercise, i)
        return (
          <span
            key={`todo-${i}`}
            aria-current={i === current ? 'step' : undefined}
            className={`${box} ${i === current ? 'border-2 border-neutral-900 text-neutral-900' : 'border border-neutral-200 text-neutral-500'}`}
          >
            <span>{i === current ? w.set(i + 1) : i + 1}</span>
            {lastLines && (
              // Last time's same set, on two lines like the done ones; "era" on the one to do now.
              <span className={`text-[11px] font-medium ${i === current ? 'text-neutral-600' : 'text-neutral-400'}`}>
                <span className="block">{i === current ? w.was(lastLines[0]) : lastLines[0]}</span>
                {lastLines[1] && <span className="block">{lastLines[1]}</span>}
              </span>
            )}
          </span>
        )
      })}
    </div>
  )
}

// Cardio is one continuous effort: no set count to report.
/*
  A finished exercise (since 2026-11-30): the whole card in the area's colour and, where the photos were,
  one row per set with its tick (10 × 40 kg; 45 s; 25′ · 4,2 km · 5:57/km), then the total (volume, reps or
  seconds) and what moved since the last time. "+ Serie extra" turns it back into the exercise for one
  more set (there the sets can also be deleted).
*/
function DoneCard({
  item,
  index,
  count,
  readOnly,
  last,
  onNext,
  onMore,
}: {
  item: SessionItem
  index: number
  count: number
  readOnly: boolean
  last: boolean
  onNext: () => void
  onMore: () => void
}) {
  const { exercise, sets } = item
  const r = doneResult(exercise.kind as ExerciseKind, !!exercise.timed, sets, item.last?.sets ?? [])
  const row = (x: SessionItem['sets'][number]) =>
    r.kind === 'cardio'
      ? [
          x.durationMin && `${numText(x.durationMin)}′`,
          x.distanceKm && `${numText(x.distanceKm)} km`,
          x.distanceKm && x.durationMin && pace(x.distanceKm, x.durationMin),
          x.avgHr && `${x.avgHr} bpm`,
        ]
          .filter(Boolean)
          .join(' · ')
      : r.kind === 'hold'
        ? `${x.reps ?? '–'} s`
        : `${x.reps ?? '–'}${x.loadKg ? ` × ${numText(x.loadKg)} kg` : ` ${w.repsShort}`}`
  const total =
    r.kind === 'cardio'
      ? null
      : r.kind === 'hold'
        ? w.done.held(r.total)
        : r.volume
          ? w.done.volume(Math.round(r.volume).toLocaleString(intl))
          : w.done.reps(r.total)
  const delta =
    r.kind === 'cardio' || !r.delta
      ? null
      : 'load' in r.delta
        ? w.done.load(r.delta.load)
        : 'reps' in r.delta
          ? w.done.moreReps(r.delta.reps)
          : w.done.moreSecs(r.delta.secs)
  return (
    <div className="no-scrollbar flex h-full flex-col gap-3 overflow-y-auto rounded-3xl bg-accent-500 p-5 text-white [@media(max-height:720px)]:gap-2 [@media(max-height:720px)]:p-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-[11px] font-bold tracking-wider text-black/65 uppercase">
            {w.exerciseOf(index + 1, count)} · {w.done.label}
          </p>
          <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-black text-lg font-black text-accent-500">
            ✓
          </span>
        </div>
        <p className="mt-0.5 line-clamp-2 font-display text-4xl leading-[0.95] font-extrabold uppercase">{exercise.name}</p>
      </div>
      <div className="flex min-h-0 flex-1 flex-col justify-center gap-1.5">
        <ol className="space-y-1.5">
          {sets.map((x, i) => (
            <li key={x.id} className="flex items-center gap-3 rounded-2xl bg-black/10 px-3 py-2.5">
              <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-black text-xs font-black text-accent-500">
                ✓
              </span>
              <span className="flex-1 text-sm font-semibold">{r.kind === 'cardio' ? w.done.done : w.set(i + 1)}</span>
              <span className="font-display text-2xl leading-none font-extrabold tabular-nums">{row(x)}</span>
            </li>
          ))}
        </ol>
        {(total || delta) && (
          <p className="flex flex-wrap justify-between gap-x-3 px-1 pt-1 text-xs font-semibold">
            {total && <span className="text-black/65">{total}</span>}
            {delta && <span>{delta}</span>}
          </p>
        )}
      </div>
      <button type="button" onClick={onNext} className="w-full rounded-full bg-black py-4 text-base font-bold tracking-wide text-accent-500 uppercase">
        {last ? w.done.finish : w.done.next}
      </button>
      {!readOnly && (
        <button type="button" onClick={onMore} className="hit w-full py-1 text-center text-sm font-semibold text-black/65">
          {w.done.more}
        </button>
      )}
    </div>
  )
}

// A skipped exercise: the done card's negative (grey, striped, dashed), with what was planned and a way to do it after all.
function SkippedCard({
  item,
  index,
  count,
  readOnly,
  last,
  onNext,
  onUndo,
}: {
  item: SessionItem
  index: number
  count: number
  readOnly: boolean
  last: boolean
  onNext: () => void
  onUndo: () => void
}) {
  const { exercise, target } = item
  return (
    <div className="no-scrollbar flex h-full flex-col gap-3 overflow-y-auto rounded-3xl border-2 border-dashed border-neutral-300 bg-neutral-50 stripes-soft p-5 [@media(max-height:720px)]:gap-2 [@media(max-height:720px)]:p-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-[11px] font-bold tracking-wider text-neutral-500 uppercase">
            {w.exerciseOf(index + 1, count)} · {w.skippedCard.label}
          </p>
          <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-neutral-200 text-lg font-black text-neutral-600">
            ↷
          </span>
        </div>
        <p className="mt-0.5 line-clamp-2 font-display text-4xl leading-[0.95] font-extrabold text-neutral-500 uppercase">{exercise.name}</p>
      </div>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1.5 text-center">
        <p className="text-sm text-neutral-500">{readOnly ? w.skippedCard.notDone : w.skippedCard.hint}</p>
        {target && <p className="text-xs text-neutral-400">{w.skippedCard.planned(targetLabel({ ...target, exercise }, { long: true }))}</p>}
      </div>
      <Button className="w-full py-4 text-base" onClick={onNext}>
        {last ? w.done.finish : w.done.next}
      </Button>
      {!readOnly && (
        <Button variant="secondary" className="w-full py-3.5 text-base" onClick={onUndo}>
          {w.skippedCard.undo}
        </Button>
      )}
    </div>
  )
}

// The rest, docked under the cards: it runs whatever card is on screen. `next` = what comes after it
// ("Panca piana · Serie 2 di 3"); `onOpen` goes back to that card when another one is on screen.
function RestTimer({
  until: end,
  total,
  next,
  label,
  onOpen,
  onDone,
  onExtend,
}: {
  until: number
  total: number
  // `next` names what comes after in the notification; `label` says it on screen.
  next: string
  label: string
  onOpen?: () => void
  onDone: () => void
  onExtend: () => void
}) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [])
  const left = Math.max(0, Math.ceil((end - now) / 1000))
  const ending = left > 0 && left <= 3
  const over = left === 0
  // The story re-renders while swiping: the end must not fire again for a new onDone.
  const doneRef = useRef(onDone)
  useEffect(() => {
    doneRef.current = onDone
  })

  // In another app the page sleeps: the server sends the "rest over" notification at the end
  // instead, cancelled when the app comes back (or the rest ends or is skipped here).
  const [notify, setNotify] = useState(pushEnabled)
  useEffect(() => {
    if (!notify) return
    const onVisibility = () => (document.hidden ? scheduleTimerPush('rest', end, w.restDone, next ? w.yourTurn(next) : w.restDone) : cancelTimerPush('rest'))
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      cancelTimerPush('rest')
    }
  }, [notify, end, next])
  // Last three seconds beep, the end beeps long.
  useEffect(() => {
    if (left > 0 && left <= 3) tick()
  }, [left])
  useEffect(() => {
    if (!over) return
    goSound()
    buzz([200, 100, 200])
    const timer = setTimeout(() => doneRef.current(), 1200)
    return () => clearTimeout(timer)
  }, [over])

  return (
    <div className="space-y-2 rounded-2xl bg-accent-600 px-4 py-3 text-white">
      <div className="flex items-center gap-3">
        <p key={ending ? left : 'run'} className={`font-display text-5xl leading-none font-extrabold tabular-nums ${ending ? 'beat' : ''}`}>
          {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
        </p>
        <button type="button" disabled={!onOpen} onClick={onOpen} className="min-w-0 flex-1 text-left">
          <span className="block text-[11px] font-bold tracking-wider uppercase">{over ? w.go : w.rest}</span>
          {label && (
            <span className="line-clamp-2 text-xs font-semibold opacity-70">
              {w.then(label)}
              {onOpen ? ' ›' : ''}
            </span>
          )}
        </button>
        <button type="button" className="hit shrink-0 rounded-full bg-black/15 px-3 py-2 text-xs font-bold uppercase" onClick={onExtend}>
          +15″
        </button>
        <button type="button" className="hit shrink-0 rounded-full bg-black px-3 py-2 text-xs font-bold text-accent-500 uppercase" onClick={onDone}>
          {w.skip}
        </button>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-black/20">
        <div className="h-full bg-black transition-[width] duration-200" style={{ width: `${Math.min(1, left / total) * 100}%` }} />
      </div>
      {!notify && pushSupported() && Notification.permission !== 'denied' && (
        <button
          type="button"
          className="w-full text-center text-[11px] font-semibold underline underline-offset-2 opacity-80"
          onClick={() => void enablePush().then((r) => setNotify(r === 'ok'))}
        >
          {w.notifyMe}
        </button>
      )}
    </div>
  )
}

/*
  Run timer on cardio cards: start, pause, finish. It follows timestamps saved on the device, so it
  keeps time with the phone locked or the page reloaded. With a planned duration it counts towards
  it (bar, "mancano…", beeps in the last 3 seconds, a long one and a notification when the app is
  in background at the goal) and keeps going after it. "Fine" stops it for good: the card says it is
  over (time, a check mark), the minutes go in the field, and the set is saved with km and HR.
  "Riprendi" there undoes a "Fine" tapped by mistake.
*/
type Run = { acc: number; since: number | null; ended?: boolean }
const r = w.run

function loadRun(key: string): Run | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as Run | null
  } catch {
    return null
  }
}
function saveRun(key: string, run: Run | null) {
  try {
    if (run) localStorage.setItem(key, JSON.stringify(run))
    else localStorage.removeItem(key)
  } catch {
    // Storage unavailable: the timer lives in memory only.
  }
}
const clock = (sec: number) => {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = String(sec % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

function RunTimer({
  storageKey,
  goalMin,
  onRunning,
  onStop,
}: {
  storageKey: string
  goalMin: number | null
  onRunning: (on: boolean) => void
  onStop: (minutes: number) => void
}) {
  const [run, setRunState] = useState<Run | null>(() => loadRun(storageKey))
  const setRun = (x: Run | null) => {
    setRunState(x)
    saveRun(storageKey, x)
    onRunning(!!x && !x.ended)
  }
  const now = useNow(run?.since ? 250 : 60_000)
  // `now` can lag the start by one tick of the slow clock: never below zero.
  const ms = run ? Math.max(0, run.acc + (run.since ? now - run.since : 0)) : 0
  const sec = Math.floor(ms / 1000)
  const goalSec = goalMin ? Math.round(goalMin * 60) : null
  const left = goalSec ? goalSec - sec : null
  const ending = !!run?.since && left !== null && left > 0 && left <= 3

  useEffect(() => {
    if (ending) tick()
  }, [ending, left])
  // The goal reached while watching: a long beep, once.
  const reached = left !== null && left <= 0
  const [beeped, setBeeped] = useState(reached)
  useEffect(() => {
    if (!reached || beeped || !run?.since) return
    goSound()
    buzz([200, 100, 200])
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the beep fires once, when the clock gets there
    setBeeped(true)
  }, [reached, beeped, run?.since])
  // In another app (or the phone locked) the page sleeps: the goal arrives as a notification.
  const goalAt = run?.since && goalSec && !reached ? run.since + goalSec * 1000 - run.acc : null
  useEffect(() => {
    if (!goalAt || !goalMin) return
    const onVisibility = () => (document.hidden ? scheduleTimerPush('run', goalAt, r.reached, r.reachedBody(goalMin)) : cancelTimerPush('run'))
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      cancelTimerPush('run')
    }
  }, [goalAt, goalMin])

  if (!run)
    return (
      <Button
        className="w-full py-4 text-base"
        onClick={() => {
          unlockAudio()
          setRun({ acc: 0, since: Date.now() })
        }}
      >
        {r.start}
      </Button>
    )

  if (run.ended)
    return (
      <div className="flex items-center gap-4 rounded-2xl bg-accent-600/10 p-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent-600 text-2xl font-bold text-white">✓</span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{r.finished}</p>
          <p className="font-display text-4xl leading-none font-extrabold tabular-nums">{clock(sec)}</p>
          <p className="mt-1 text-xs text-neutral-600">{r.finishedHint}</p>
        </div>
        <button
          type="button"
          className="shrink-0 self-start rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-semibold text-neutral-600"
          onClick={() => setRun({ acc: run.acc, since: Date.now() })}
        >
          {r.resume}
        </button>
      </div>
    )

  const paused = !run.since
  return (
    <div className="space-y-3 rounded-2xl bg-accent-600 p-4 text-white">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-wider uppercase">{paused ? r.paused : reached ? r.reached : goalMin ? r.goal(goalMin) : w.minutes}</p>
        </div>
        <p
          key={ending ? left : 'run'}
          className={`font-display text-6xl leading-none font-extrabold tabular-nums ${ending ? 'beat' : ''} ${paused ? 'opacity-60' : ''}`}
        >
          {clock(sec)}
        </p>
      </div>
      {goalSec && (
        <div className="h-1.5 overflow-hidden rounded-full bg-black/20">
          <div className="h-full bg-black transition-[width] duration-200" style={{ width: `${Math.min(1, sec / goalSec) * 100}%` }} />
        </div>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          className="flex-1 rounded-full bg-black/15 py-2.5 text-xs font-bold uppercase"
          onClick={() => setRun(paused ? { acc: run.acc, since: Date.now() } : { acc: ms, since: null })}
        >
          {paused ? r.resume : r.pause}
        </button>
        <button
          type="button"
          className="flex-1 rounded-full bg-black py-2.5 text-xs font-bold text-accent-500 uppercase"
          onClick={() => {
            goSound()
            buzz([200, 100, 200])
            setRun({ acc: ms, since: null, ended: true })
            onStop(Math.max(1, Math.round(ms / 6000) / 10))
          }}
        >
          {r.stop}
        </button>
      </div>
      <p className="text-center text-[11px] font-semibold opacity-80">{r.hint}</p>
    </div>
  )
}

/*
  Held positions (plank, wall sit): no reps to count. Pick the seconds, tap "Via", a 3-2-1
  countdown, then the clock runs up to the target: there it stops by itself, logs the set and the
  rest starts (no need to get up and tap). "Stop" ends it earlier. Impostazioni → "Plank oltre il
  tempo" keeps it counting past the target until "Stop" instead.
  Sided holds (side plank): the seconds are the total, half per side: first side, a 5-second
  "cambia lato" countdown, second side, then the total is logged.
*/
const SWITCH_MS = 5000

function Hold({
  seconds,
  onSeconds,
  set,
  extra,
  pending,
  sided,
  onStop,
}: {
  seconds: number
  onSeconds: (s: number) => void
  set: string
  extra: boolean
  pending: boolean
  sided: boolean
  onStop: (held: number) => void
}) {
  const [phase, setPhase] = useState<'idle' | 'count' | 'hold'>('idle')
  const [zero, setZero] = useState(0) // when the current hold starts (end of the countdown)
  const [now, setNow] = useState(() => Date.now())
  // Sided: which side is running, and the seconds already held on the first one.
  const [side, setSide] = useState<1 | 2>(1)
  const [banked, setBanked] = useState(0)
  useEffect(() => {
    if (phase === 'idle') return
    const timer = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(timer)
  }, [phase])
  const goal = sided ? Math.ceil(seconds / 2) : seconds
  const countLeft = Math.ceil((zero - now) / 1000)
  const held = Math.max(0, Math.floor((now - zero) / 1000))
  const reached = phase === 'hold' && held >= goal

  useEffect(() => {
    if (phase !== 'count') return
    if (countLeft <= 0) {
      goSound()
      buzz(300)
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the timer moves on to its next phase when the clock gets there
      setPhase('hold')
    } else {
      tick()
      buzz(60)
    }
  }, [phase, countLeft])
  // The last three seconds before the target beep; reaching it beeps long.
  const closing = phase === 'hold' && held < goal && goal - held <= 3
  useEffect(() => {
    if (closing) tick()
  }, [closing, held])
  const [overrun] = useState(holdOverrun)
  useEffect(() => {
    if (!reached) return
    goSound()
    buzz([200, 100, 200])
    if (sided && side === 1) {
      // First side done: switch, with a short countdown before the second.
      const at = Date.now()
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the timer moves on to its next phase when the clock gets there
      setBanked(goal)
      setSide(2)
      setNow(at)
      setZero(at + SWITCH_MS)
      setPhase('count')
    } else if (sided || !overrun) {
      setPhase('idle')
      onStop(banked + goal)
    }
    // Once, when the target is reached.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reached])

  const start = () => {
    const at = Date.now()
    setSide(1)
    setBanked(0)
    setNow(at)
    setZero(at + 3000)
    setPhase('count')
  }
  const stop = () => {
    setPhase('idle')
    onStop(banked + held)
  }
  const sideLabel = sided ? (side === 1 ? w.firstSide : w.secondSide) : null

  if (phase === 'count')
    return (
      <div className="space-y-3 text-center">
        <p className="text-[11px] font-bold tracking-wider text-neutral-500 uppercase">
          {side === 2 ? w.switchSide : sideLabel ? `${w.inPosition} · ${sideLabel}` : w.inPosition}
        </p>
        <p key={countLeft} className="beat font-display text-[8rem] leading-none font-extrabold text-accent-600 tabular-nums">
          {Math.max(1, countLeft)}
        </p>
        <Button variant="secondary" className="w-full" onClick={side === 2 ? stop : () => setPhase('idle')}>
          {side === 2 ? w.enough : t.common.cancel}
        </Button>
      </div>
    )

  if (phase === 'hold')
    return (
      <div className="space-y-3">
        <div className="text-center">
          <p
            className={
              reached ? 'text-[11px] font-bold tracking-wider text-accent-600 uppercase' : 'text-[11px] font-bold tracking-wider text-neutral-500 uppercase'
            }
          >
            {reached ? w.goalReached : `${w.hold} · ${sideLabel ? `${sideLabel} · ` : ''}${set}`}
          </p>
          <p className="font-display leading-none font-extrabold tabular-nums">
            <span key={closing ? held : 'run'} className={closing ? 'inline-block beat text-[7rem] text-accent-600' : 'text-[7rem]'}>
              {held}
            </span>
            <span className="text-3xl text-neutral-400">/{goal} s</span>
          </p>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-neutral-200">
          <div className="h-full bg-accent-600 transition-[width] duration-100" style={{ width: `${Math.min(1, held / Math.max(1, goal)) * 100}%` }} />
        </div>
        <Button className="w-full py-4 text-base" disabled={pending} onClick={stop}>
          Stop ✓
        </Button>
      </div>
    )

  // Sided: steps of 10 s (5 per side), never below 10.
  const step = sided ? 10 : 5
  return (
    <div className="space-y-3">
      <div className="text-center">
        <p className="text-[11px] font-bold tracking-wider text-neutral-500 uppercase">
          {extra ? w.extraSetTitle : set} · {w.holdFor}
        </p>
        <div className="flex items-center justify-center gap-4">
          <button
            type="button"
            aria-label={w.lessSec(step)}
            className="flex size-11 items-center justify-center rounded-full bg-neutral-200 text-xl font-bold"
            onClick={() => onSeconds(Math.max(step, seconds - step))}
          >
            −
          </button>
          <p className="font-display leading-none font-extrabold tabular-nums">
            <span className="text-7xl">{seconds}</span>
            <span className="text-3xl text-neutral-400"> s</span>
          </p>
          <button
            type="button"
            aria-label={w.moreSec(step)}
            className="flex size-11 items-center justify-center rounded-full bg-neutral-200 text-xl font-bold"
            onClick={() => onSeconds(seconds + step)}
          >
            +
          </button>
        </div>
        {sided && <p className="mt-1 text-xs font-semibold text-neutral-500">{w.secPerSide(Math.ceil(seconds / 2))}</p>}
      </div>
      <Button className="w-full py-4 text-base" onClick={start}>
        {w.start}
      </Button>
    </div>
  )
}

// Minutes since the session started (never started: 1, the least a finished session can last).
const elapsedSince = (iso: string | null) => (iso ? Math.min(600, Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000))) : 1)

function NumberField({
  label,
  value,
  onChange,
  numeric,
  placeholder = '–',
}: {
  label: string
  value: string
  onChange: (v: string) => void
  numeric?: boolean
  placeholder?: string
}) {
  return (
    <label className="block rounded-2xl bg-neutral-100 p-2">
      <span className="block text-center text-[10px] font-bold tracking-wider text-neutral-500 uppercase">{label}</span>
      <input
        inputMode={numeric ? 'numeric' : 'decimal'}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full min-w-0 bg-transparent text-center font-display text-3xl font-extrabold tabular-nums outline-none placeholder:text-neutral-400"
      />
    </label>
  )
}

/*
  "Cambia": what is being replaced (and that sets, reps and rest stay), one search, then the exercises
  that do the same movement with the equipment here, each with its photo and what it needs, so in the gym
  one picks by what is free; "Altri muscoli" when the main muscle is not the same. Typing turns the list
  into the catalog's results. The coach, for when nothing fits, is the last row.
*/
function SwapSheet({ sessionId, item, onClose, onAskCoach }: { sessionId: number; item: SessionItem; onClose: () => void; onAskCoach: () => void }) {
  const swap = useSwap(sessionId)
  const target = item.target!
  const current = item.exercise
  const choose = (id: number) => swap.mutate({ plannedExerciseId: target.exerciseId, exerciseId: id === target.exerciseId ? null : id }, { onSuccess: onClose })
  const tagClass = 'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide whitespace-nowrap uppercase'
  return (
    <Sheet title={w.swapTitle} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl bg-neutral-100 p-2.5">
          <ExerciseThumb media={current.media} className="size-13" fallback={<IconDumbbell className="size-5 text-neutral-400" />} />
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-bold tracking-wider text-neutral-500 uppercase">{w.swapInstead}</span>
            <span className="block truncate font-semibold text-neutral-900">{current.name}</span>
            <span className="block text-xs text-neutral-500">{w.swapKeeps}</span>
          </span>
        </div>
        <ExercisePicker
          placeholder={w.searchCatalog}
          resultsLabel={w.inCatalog}
          onPick={(e) => choose(e.id)}
          empty={
            <div className="space-y-1 pt-2">
              <p className="text-[11px] font-bold tracking-wider text-neutral-500 uppercase">{w.swapSame}</p>
              {item.alternatives.length > 0 ? (
                <ul className="divide-y divide-neutral-200">
                  {item.alternatives.map((a) => (
                    <li key={a.id}>
                      <ExerciseRow
                        exercise={a}
                        disabled={swap.isPending}
                        onPick={() => choose(a.id)}
                        tag={
                          a.id === target.exerciseId ? (
                            <span className={`${tagClass} bg-neutral-100 text-neutral-600`}>{w.asPlanned}</span>
                          ) : (
                            a.muscles[0] !== current.muscles[0] && <span className={`${tagClass} bg-amber-500/15 text-amber-600`}>{w.otherMuscles}</span>
                          )
                        }
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-1 text-sm text-neutral-500">{w.swapNone}</p>
              )}
            </div>
          }
        />
        <button
          type="button"
          className="flex w-full items-center gap-3 rounded-2xl bg-neutral-100 px-4 py-3 text-left text-sm text-neutral-700"
          onClick={onAskCoach}
        >
          <IconChat className="size-5 shrink-0 text-neutral-500" />
          <span className="flex-1">{w.askCoachSwap}</span>
          <span aria-hidden className="text-lg text-neutral-400">
            ›
          </span>
        </button>
      </div>
    </Sheet>
  )
}

// The last story card: what was done and "Termina". Finishing stops the clock right away; how it
// felt (effort slider, notes) is asked on its own screen, outside the session.
function FinishCard({ view, cards, onAdd }: { view: SessionView; cards: SessionItem[]; onAdd: () => void }) {
  const { session } = view
  const navigate = useNavigate()
  const finish = useFinishSession(session.id)
  const remove = useDeleteSession()
  const finished = !!session.finishedAt
  // Minutes so far, kept current; "Termina" reads the clock again when tapped.
  useNow(15_000)
  const elapsed = elapsedSince(session.startedAt)
  const doneCount = cards.filter(isDone).length
  const skippedCount = cards.filter((c) => isSkipped(c, session)).length
  const left = cards.length - doneCount - skippedCount
  // Strength sets only: cardio is one continuous effort.
  const setCount = cards.reduce((s, c) => s + (c.exercise.kind === 'cardio' ? 0 : c.sets.length), 0)
  const toEffort = () => navigate({ to: '/allenamento/fatica/$id', params: { id: String(session.id) }, replace: true })

  if (finished) return <SessionSummary view={view} cards={cards} onEditEffort={toEffort} />

  return (
    <Card>
      <div>
        <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{w.end}</p>
        <p className="mt-1 font-display text-4xl leading-[0.95] font-extrabold uppercase">{w.finishedQ}</p>
      </div>
      <div className={`grid gap-3 ${setCount ? 'grid-cols-3' : 'grid-cols-2'}`}>
        <Metric value={`${doneCount}/${cards.length}`} label={w.exercisesLabel} />
        {setCount > 0 && <Metric value={setCount} label={t.training.setsLabel} />}
        <Metric value={elapsed} unit="min" label={w.soFar} />
      </div>
      {left > 0 && (
        <p className="text-sm text-neutral-500">
          {w.left(left)}: {w.leftHint}
        </p>
      )}
      {skippedCount > 0 && <p className="text-sm text-neutral-500">{w.skippedLeft(skippedCount)}</p>}
      <PendingSync />
      {finish.error && <p className="text-sm text-red-600">{finish.error.message}</p>}

      <div className="mt-auto space-y-2">
        <Button
          className="w-full py-4 text-base"
          disabled={finish.isPending}
          onClick={() =>
            finish
              .mutateAsync({ durationMin: elapsedSince(session.startedAt), rpe: null, notes: null })
              .then(toEffort)
              .catch(() => {})
          }
        >
          {w.finishWorkout}
        </Button>
        <div className="flex justify-between text-sm">
          <button type="button" className="py-1 text-neutral-500" onClick={onAdd}>
            {w.addOffPlan}
          </button>
          <button
            type="button"
            className="py-1 text-red-600"
            disabled={remove.isPending}
            onClick={() =>
              ask(t.training.deleteSession, { message: t.training.setsLost }).then((ok) => {
                if (!ok) return
                // Leave first: this screen is about a session that is going away.
                navigate({ to: '/allenamento', replace: true })
                remove.mutate(session.id)
              })
            }
          >
            {t.common.delete}
          </button>
        </div>
      </div>
    </Card>
  )
}

// A finished session at a glance: numbers, how hard it felt (in words), what was done per exercise.
function SessionSummary({ view, cards, onEditEffort }: { view: SessionView; cards: SessionItem[]; onEditEffort: () => void }) {
  const { session } = view
  const navigate = useNavigate()
  const remove = useDeleteSession()
  const worked = cards.filter((c) => c.sets.length > 0)
  const notDone = cards.filter((c) => !c.sets.length)
  const sets = worked.reduce((n, c) => n + (c.exercise.kind === 'cardio' ? 0 : c.sets.length), 0)
  const tonnage = Math.round(worked.reduce((t, c) => t + c.sets.reduce((u, x) => u + (c.exercise.timed ? 0 : (x.reps ?? 0) * (x.loadKg ?? 0)), 0), 0))
  const km = Math.round(worked.reduce((t, c) => t + c.sets.reduce((u, x) => u + (x.distanceKm ?? 0), 0), 0) * 10) / 10
  const skipped = notDone.length

  return (
    <Card>
      <div>
        <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">
          {w.completedOn} · <span className="capitalize">{formatDay(session.date)}</span>
        </p>
        <p className="mt-1 line-clamp-2 font-display text-4xl leading-[0.95] font-extrabold uppercase">{sessionLabel(session)}</p>
        <p className="mt-1 text-xs text-neutral-500">
          {session.activity ? w.logged : [t.labels.levels[session.level as Level], session.place && t.labels.places[session.place]].filter(Boolean).join(' · ')}
        </p>
      </div>
      <div className={`grid gap-2 ${sets ? 'grid-cols-4' : 'grid-cols-3'}`}>
        <Metric value={Math.round(session.durationMin ?? 0)} unit="′" label={t.training.durationLabel} />
        {sets > 0 && <Metric value={sets} label={t.training.setsLabel} />}
        {km ? (
          <Metric value={km.toLocaleString(intl)} unit="km" label={w.distance} />
        ) : (
          <Metric value={tonnage ? tonnage.toLocaleString(intl) : '—'} unit={tonnage ? 'kg' : undefined} label={w.volume} />
        )}
        <Metric value={session.kcalEst ? Math.round(session.kcalEst) : '—'} label={w.kcal} />
      </div>
      <PendingSync />
      <button type="button" onClick={onEditEffort} className="block w-full rounded-2xl bg-neutral-100 p-3 text-left">
        <Effort rpe={session.rpe} />
      </button>
      {session.notes && <p className="rounded-2xl bg-neutral-100 px-3 py-2 text-sm text-neutral-700 italic">“{session.notes}”</p>}
      {view.routines && (
        <p className="text-xs text-neutral-500">
          {w.warmupDone(session.warmupDone)} · {w.cooldownDone(session.cooldownDone)}
        </p>
      )}

      {/* The list scrolls inside the card, so it never runs under the buttons; on very short
          screens it keeps a few rows and the whole card scrolls instead. */}
      <div className="flex min-h-28 flex-1 flex-col gap-1">
        <p className="text-[11px] font-bold tracking-wider text-neutral-500 uppercase">
          {t.training.exercises(worked.length)}
          {skipped > 0 ? ` · ${w.skipped(skipped)}` : ''}
        </p>
        <ul className="no-scrollbar min-h-0 flex-1 divide-y divide-neutral-200 overflow-y-auto text-sm">
          {worked.map((c) => (
            <li key={itemKey(c)} className="flex items-baseline justify-between gap-3 py-1.5">
              <span className="min-w-0 truncate">{c.exercise.name}</span>
              <span className="shrink-0 text-xs font-semibold text-neutral-600 tabular-nums">{setsSummary(c)}</span>
            </li>
          ))}
          {/* What was left out stays in the list, crossed out. */}
          {notDone.map((c) => (
            <li key={itemKey(c)} className="flex items-baseline justify-between gap-3 py-1.5 text-neutral-500">
              <span className="min-w-0 truncate line-through decoration-neutral-400">{c.exercise.name}</span>
              <span className="shrink-0 text-xs font-semibold">↷ {w.skippedCard.label}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-2">
        <Link to="/allenamento" className="block rounded-full bg-accent-600 py-4 text-center text-base font-bold tracking-wide text-white uppercase">
          {t.training.backToToday}
        </Link>
        <div className="flex justify-between text-sm">
          <button type="button" className="py-1 text-neutral-500" onClick={onEditEffort}>
            {w.editEffort}
          </button>
          {/* Logged by mistake: it goes away with its sets (leave first, then delete). */}
          <button
            type="button"
            className="py-1 text-red-600"
            disabled={remove.isPending}
            onClick={() =>
              ask(t.training.deleteWorkoutAsk, { message: t.training.deleteWorkoutHint, confirmLabel: t.common.delete }).then((ok) => {
                if (!ok) return
                navigate({ to: '/allenamento', replace: true })
                remove.mutate(session.id)
              })
            }
          >
            {t.training.deleteWorkout}
          </button>
        </div>
      </div>
    </Card>
  )
}

// "12 · 12 · 10 × 14 kg", "30 · 30 · 25 s", "5 km in 30′".
function setsSummary(c: SessionItem) {
  const { sets, exercise } = c
  if (exercise.kind === 'cardio')
    return sets.map((x) => [x.distanceKm && `${x.distanceKm} km`, x.durationMin && `${x.durationMin}′`].filter(Boolean).join(` ${w.in} `)).join(', ')
  const reps = sets.map((x) => x.reps ?? '–').join(' · ')
  if (exercise.timed) return `${reps} s`
  const loads = [...new Set(sets.map((x) => x.loadKg).filter((x): x is number => !!x))]
  return loads.length === 0
    ? `${reps} ${w.repsShort}`
    : loads.length === 1
      ? `${reps} × ${numText(loads[0])} kg`
      : sets.map((x) => `${x.reps ?? '–'}×${numText(x.loadKg ?? 0)}`).join(' · ')
}

// How to do the movement, in one sheet (catalog exercises): the cue to keep in mind, the steps and the
// mistakes to avoid. The muscles it works are on the card (the small figure on the photo).
function InfoSheet({ name, tips, onClose }: { name: string; tips: ExerciseTips; onClose: () => void }) {
  return (
    <Sheet title={name} onClose={onClose}>
      <div className="space-y-5">
        <p className="rounded-2xl bg-accent-500/10 px-4 py-3 text-base leading-snug font-semibold text-neutral-900">{tips.cue}</p>
        <section>
          <h2 className="mb-2 text-[11px] font-bold tracking-wider text-neutral-500 uppercase">{w.tipsSteps}</h2>
          <ol className="space-y-2.5">
            {tips.how.map((step, i) => (
              <li key={i} className="flex gap-3">
                <span className="w-5 shrink-0 font-display text-xl leading-none font-extrabold text-accent-600">{i + 1}</span>
                <span className="text-sm leading-snug text-neutral-800">{step}</span>
              </li>
            ))}
          </ol>
        </section>
        <section>
          <h2 className="mb-2 text-[11px] font-bold tracking-wider text-neutral-500 uppercase">{w.tipsMistakes}</h2>
          <ul className="space-y-2.5">
            {tips.mistakes.map((m, i) => (
              <li key={i} className="flex gap-3">
                <span aria-hidden className="w-5 shrink-0 text-center text-base leading-tight font-bold text-red-600">
                  ✕
                </span>
                <span className="text-sm leading-snug text-neutral-800">{m}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Sheet>
  )
}

// The trainer's ramp-up sets before the first work set, from the load about to be used: suggested, not logged.
function WarmupSets({ count, workLoad }: { count: number; workLoad: number | null }) {
  const ladder = warmupLadder(count, workLoad)
  const withLoads = ladder.every((s) => s.loadKg != null)
  return (
    <p className="line-clamp-2 text-xs text-neutral-700">
      <span className="font-bold tracking-wider text-accent-600 uppercase">{w.warmupTitle}</span>{' '}
      {withLoads ? ladder.map((s) => `${numText(s.loadKg)} kg × ${s.reps}`).join(' · ') : w.warmupLight(ladder.map((s) => s.reps))}
    </p>
  )
}

// What the prescription means, with this exercise's own numbers.
function PrescriptionSheet({ item, onClose }: { item: SessionItem; onClose: () => void }) {
  const p = item.target!
  const x = w.explain
  const { exercise } = item
  const timed = !!exercise.timed
  const pyramid = !timed && p.repsBySet && p.repsBySet.length >= 2 ? p.repsBySet : null
  const range = pyramid
    ? schemeText(pyramid)
    : p.repsMin && p.repsMax && p.repsMin !== p.repsMax
      ? `${p.repsMin}–${p.repsMax}`
      : (p.repsMax ?? p.repsMin ?? (timed ? DEFAULT_HOLD_SEC : null))
  const rows: [string, string][] = []
  if (exercise.kind === 'cardio') {
    if (p.durationMin) rows.push([`${p.durationMin}′`, x.duration])
    if (p.distanceKm) rows.push([`${p.distanceKm} km`, x.distance])
    if (p.targetPace) rows.push([p.targetPace, x.pace])
    if (p.hrZone) rows.push([`Z${p.hrZone}`, x.zone])
  } else {
    if (p.sets) rows.push([t.training.sets(p.sets), x.sets(p.sets)])
    if (range)
      rows.push(
        timed
          ? [`${range} s`, x.hold]
          : [x.repsKey(range), pyramid ? x.pyramid(pyramid) : p.repsMin && p.repsMax && p.repsMin !== p.repsMax ? x.range(p.repsMin, p.repsMax) : x.reps],
      )
    if (p.warmupSets) rows.push([x.warmupKey(p.warmupSets), x.warmup])
    if (p.targetLoadKg) rows.push([`${numText(p.targetLoadKg)} kg`, x.load])
    if (p.targetRpe) rows.push([`RPE ${p.targetRpe}`, x.rpe(p.targetRpe, Math.max(0, 10 - p.targetRpe))])
    if (p.restSec) rows.push([`${t.training.target.rest} ${p.restSec}″`, x.rest])
  }
  return (
    <Sheet title={w.explainTitle} onClose={onClose}>
      <dl className="space-y-3">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-3">
            <dt className="w-20 shrink-0 font-display text-xl leading-tight font-extrabold text-neutral-900">{k}</dt>
            <dd className="text-sm text-neutral-600">{v}</dd>
          </div>
        ))}
      </dl>
    </Sheet>
  )
}
