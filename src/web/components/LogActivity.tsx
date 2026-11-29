import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { ActivityIcon } from './icons'
import { Sheet } from './Sheet'
import { Button, Field, Input, Segmented, TextArea } from './ui'
import { addDays } from '@/shared/nutrition'
import { PICKABLE_ACTIVITIES, activityOf, pace, type ActivityId } from '@/shared/training'
import { todayISO } from '@/web/lib/diary'
import { parseDecimal } from '@/web/lib/num'
import { t } from '@/web/lib/i18n'
import { useLogActivity } from '@/web/lib/training'

/*
  "Registra attività": something done outside the app (a run tracked by the watch, a padel match).
  Pick the activity, then day, minutes and, for runs and the like, km and heart rate. Saved as a
  finished session; then the usual effort screen asks how hard it was.
*/
const w = t.training.log

export function LogActivity({ onClose }: { onClose: () => void }) {
  const [activity, setActivity] = useState<ActivityId | null>(null)
  if (!activity) return <Pick onClose={onClose} onPick={setActivity} />
  return <Details activity={activity} onBack={() => setActivity(null)} onClose={onClose} />
}

// First step: what was it?
function Pick({ onPick, onClose }: { onPick: (id: ActivityId) => void; onClose: () => void }) {
  return (
    <Sheet title={w.title} onClose={onClose}>
      <div className="grid grid-cols-3 gap-2">
        {PICKABLE_ACTIVITIES.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => onPick(a.id)}
            className="flex flex-col items-center gap-1.5 rounded-2xl bg-neutral-100 px-2 py-3 text-center active:bg-neutral-200"
          >
            <ActivityIcon id={a.id} className="size-8 text-accent-700" />
            <span className="text-xs leading-tight font-semibold text-neutral-900">{t.labels.activities[a.id]}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-neutral-500">{w.hint}</p>
    </Sheet>
  )
}

function Details({ activity: id, onBack, onClose }: { activity: ActivityId; onBack: () => void; onClose: () => void }) {
  const navigate = useNavigate()
  const log = useLogActivity()
  const activity = activityOf(id)!
  const today = todayISO()
  const yesterday = addDays(today, -1)
  const [date, setDate] = useState(today)
  const [minutes, setMinutes] = useState('')
  const [km, setKm] = useState('')
  const [hr, setHr] = useState('')
  const [notes, setNotes] = useState('')
  const distance = 'exercise' in activity
  const min = parseDecimal(minutes)
  const dist = parseDecimal(km)
  const avgHr = parseDecimal(hr)
  const valid = !!min && min >= 1 && min <= 600 && date <= today && (avgHr === null || (avgHr >= 30 && avgHr <= 240))
  const speed = distance && min && dist ? pace(dist, min) : null

  // mutateAsync, not onSuccess: the sheet unmounts as soon as we navigate.
  const save = () =>
    log
      .mutateAsync({
        date,
        activity: id,
        durationMin: min!,
        distanceKm: distance ? dist : null,
        avgHr: distance && avgHr ? Math.round(avgHr) : null,
        notes: notes.trim() || null,
      })
      .then((s) => navigate({ to: '/allenamento/fatica/$id', params: { id: String(s.id) } }))
      .catch(() => {})

  return (
    <Sheet title={t.labels.activities[id]} onClose={onClose}>
      <Segmented
        value={date === today ? 'oggi' : date === yesterday ? 'ieri' : 'altro'}
        options={[
          { value: 'oggi', label: t.common.today },
          { value: 'ieri', label: t.common.yesterday },
          { value: 'altro', label: w.otherDay },
        ]}
        onChange={(v) => setDate(v === 'oggi' ? today : v === 'ieri' ? yesterday : addDays(today, -2))}
      />
      {date !== today && date !== yesterday && <Input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} />}
      <div className="grid grid-cols-2 gap-3">
        <Field label={t.training.durationLabel} hint={w.minutes}>
          <Input inputMode="numeric" value={minutes} placeholder="45" onChange={(e) => setMinutes(e.target.value)} />
        </Field>
        {distance && (
          <Field label={w.distance} hint={speed ?? 'km'}>
            <Input inputMode="decimal" value={km} placeholder={w.optional} onChange={(e) => setKm(e.target.value)} />
          </Field>
        )}
      </div>
      {distance && (
        <Field label={w.avgHr} hint="bpm">
          <Input inputMode="numeric" value={hr} placeholder={w.optional} onChange={(e) => setHr(e.target.value)} />
        </Field>
      )}
      <Field label={t.training.coachNote}>
        <TextArea value={notes} placeholder={w.notePlaceholder} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {log.error && <p className="text-sm text-red-600">{log.error.message}</p>}
      <div className="flex gap-2">
        <Button variant="secondary" onClick={onBack}>
          {t.common.back}
        </Button>
        <Button className="flex-1" disabled={!valid || log.isPending} onClick={save}>
          {w.save}
        </Button>
      </div>
    </Sheet>
  )
}
