import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { Button, Field, Input, Loading } from '@/web/components/ui'
import { todayISO } from '@/web/lib/diary'
import { parseDecimal } from '@/web/lib/num'
import { MEASURE_LABELS, useDeleteMeasurements, useMeasurements, useSaveMeasurements, type MeasureKey, type Measurement } from '@/web/lib/progress'
import { ask } from '@/web/components/Confirm'
import { t } from '@/web/lib/i18n'

export const Route = createFileRoute('/progressi/misure/modifica')({ component: EditMeasures })

const KEYS = Object.keys(MEASURE_LABELS) as MeasureKey[]

function EditMeasures() {
  const { data } = useMeasurements()
  const [date, setDate] = useState(todayISO())
  if (!data) return <Loading />
  const existing = data.find((m) => m.date === date)
  return (
    <section className="space-y-6">
      <Link to="/progressi/misure" className="text-sm text-neutral-500">
        {t.progress.backToMeasures}
      </Link>
      <h1>{existing ? t.progress.editMeasures : t.progress.newMeasures}</h1>
      <p className="text-sm text-neutral-500">{t.progress.howToMeasure}</p>
      <Field label={t.progress.date}>
        <Input type="date" max={todayISO()} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </Field>
      <MeasureForm key={`${date}-${existing?.updatedAt ?? 'new'}`} date={date} existing={existing} />
    </section>
  )
}

function MeasureForm({ date, existing }: { date: string; existing?: Measurement }) {
  const navigate = useNavigate()
  const save = useSaveMeasurements(date)
  const remove = useDeleteMeasurements()
  const [v, setV] = useState<Record<MeasureKey, string>>(
    () => Object.fromEntries(KEYS.map((k) => [k, existing?.[k] != null ? String(existing[k]) : ''])) as Record<MeasureKey, string>,
  )
  const back = () => navigate({ to: '/progressi/misure' })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate(Object.fromEntries(KEYS.map((k) => [k, parseDecimal(v[k])])), { onSuccess: back })
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        {KEYS.map((k) => (
          <Field key={k} label={MEASURE_LABELS[k].label} hint={MEASURE_LABELS[k].unit}>
            <Input inputMode="decimal" className="px-3" value={v[k]} onChange={(e) => setV((p) => ({ ...p, [k]: e.target.value }))} />
          </Field>
        ))}
      </div>
      {(save.error || remove.error) && <p className="text-sm text-red-600">{(save.error ?? remove.error)!.message}</p>}
      <Button type="submit" className="w-full" disabled={save.isPending || KEYS.every((k) => !parseDecimal(v[k]))}>
        {t.common.save}
      </Button>
      {existing && (
        <Button
          type="button"
          variant="danger"
          className="w-full"
          disabled={remove.isPending}
          onClick={() =>
            ask(t.progress.deleteMeasuresAsk).then((ok) => {
              if (!ok) return
              back()
              remove.mutate(date)
            })
          }
        >
          {t.progress.deleteMeasures}
        </Button>
      )}
    </form>
  )
}
