import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { ActivityPicker } from './ActivityPicker'
import { Sheet } from './Sheet'
import { Button, Field, Input, Segmented, TextArea } from './ui'
import { addDays } from '@/shared/nutrition'
import { activityOf, pace, type ActivityId } from '@/shared/training'
import { todayISO } from '@/web/lib/diary'
import { parseDecimal } from '@/web/lib/num'
import { useLogActivity } from '@/web/lib/training'

/*
  "Registra attività": something done outside the app (a run tracked by the watch, a padel match).
  Pick the activity, then day, minutes and, for runs and the like, km and heart rate. Saved as a
  finished session; then the usual effort screen asks how hard it was.
*/
export function LogActivity({ onClose }: { onClose: () => void }) {
  const [activity, setActivity] = useState<ActivityId | null>(null)
  if (!activity)
    return (
      <ActivityPicker
        title="Cosa hai fatto?"
        hint="Un’attività fatta fuori dall’app: la registri con durata e, per corsa, camminata e bici, i km. Conta nelle kcal del giorno e nelle statistiche."
        onClose={onClose}
        onPick={setActivity}
      />
    )
  return <Details activity={activity} onBack={() => setActivity(null)} onClose={onClose} />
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
    <Sheet title={`${activity.icon} ${activity.label}`} onClose={onClose}>
      <Segmented
        value={date === today ? 'oggi' : date === yesterday ? 'ieri' : 'altro'}
        options={[
          { value: 'oggi', label: 'Oggi' },
          { value: 'ieri', label: 'Ieri' },
          { value: 'altro', label: 'Altro giorno' },
        ]}
        onChange={(v) => setDate(v === 'oggi' ? today : v === 'ieri' ? yesterday : addDays(today, -2))}
      />
      {date !== today && date !== yesterday && <Input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} />}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Durata" hint="minuti">
          <Input inputMode="numeric" value={minutes} placeholder="45" onChange={(e) => setMinutes(e.target.value)} />
        </Field>
        {distance && (
          <Field label="Distanza" hint={speed ?? 'km'}>
            <Input inputMode="decimal" value={km} placeholder="facoltativa" onChange={(e) => setKm(e.target.value)} />
          </Field>
        )}
      </div>
      {distance && (
        <Field label="FC media" hint="bpm">
          <Input inputMode="numeric" value={hr} placeholder="facoltativa" onChange={(e) => setHr(e.target.value)} />
        </Field>
      )}
      <Field label="Nota per il coach">
        <TextArea value={notes} placeholder="es. Lungo al parco, ultimi 2 km in salita." onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {log.error && <p className="text-sm text-red-600">{log.error.message}</p>}
      <div className="flex gap-2">
        <Button variant="secondary" onClick={onBack}>
          Indietro
        </Button>
        <Button className="flex-1" disabled={!valid || log.isPending} onClick={save}>
          Registra
        </Button>
      </div>
    </Sheet>
  )
}
