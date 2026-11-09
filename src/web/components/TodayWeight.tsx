import { intl, t } from '@/web/lib/i18n'
import { useState, type FormEvent } from 'react'
import { Sheet } from './Sheet'
import { Button, Field, Input } from './ui'
import { todayISO, useSaveWeight } from '@/web/lib/diary'
import { useWeights } from '@/web/lib/history'
import { parseDecimal } from '@/web/lib/num'

/*
  Today's weigh-in, next to the Progress title: "+ Today’s weight" while missing, "76.3 kg today" once
  logged (tap to correct). The input opens in a sheet, so the one-screen Progressi page keeps its room.
*/
export function TodayWeight() {
  const today = todayISO()
  const { data } = useWeights(today, today)
  const logged = data?.find((w) => w.date === today)
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const save = useSaveWeight(today)

  const show = () => {
    setValue(logged ? logged.weightKg.toLocaleString(intl, { useGrouping: false, maximumFractionDigits: 2 }) : '')
    save.reset()
    setOpen(true)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const kg = parseDecimal(value)
    if (kg) save.mutate({ weightKg: kg }, { onSuccess: () => setOpen(false) })
  }

  return (
    <>
      <button
        type="button"
        onClick={show}
        className={
          logged
            ? 'shrink-0 rounded-full bg-neutral-100 px-3.5 py-2 text-xs font-bold tracking-wide text-neutral-900 uppercase'
            : 'shrink-0 rounded-full bg-accent-600 px-3.5 py-2 text-xs font-bold tracking-wide text-white uppercase'
        }
      >
        {logged ? t.progress.todayLogged(logged.weightKg.toLocaleString(intl)) : t.progress.todayAdd}
      </button>
      {open && (
        <Sheet title={t.progress.todayTitle} onClose={() => setOpen(false)}>
          <form onSubmit={submit} className="space-y-4">
            <Field label={t.progress.weight} hint="kg">
              <Input
                inputMode="decimal"
                placeholder={t.progress.weightPlaceholder}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                autoFocus
                required
              />
            </Field>
            {save.error && <p className="text-sm text-red-600">{save.error.message}</p>}
            <Button type="submit" disabled={save.isPending || !parseDecimal(value)} className="mt-3 w-full">
              {save.isPending ? '…' : t.common.save}
            </Button>
          </form>
        </Sheet>
      )}
    </>
  )
}
