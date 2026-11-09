import { useState, type FormEvent } from 'react'
import type { PlanInput, PlanSummary } from '@/web/lib/plans'
import { Button, Field, Input } from './ui'
import { t } from '@/web/lib/i18n'

// A plan is just a named menu: the daily targets come from the profile.
export function PlanForm({
  initial,
  onSubmit,
  onCancel,
  submitting,
  error,
}: {
  initial?: PlanSummary
  onSubmit: (input: PlanInput) => void
  onCancel?: () => void
  submitting?: boolean
  error?: string | null
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (name.trim()) onSubmit({ name: name.trim() })
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label={t.nutrition.name}>
        <Input required value={name} placeholder={t.nutrition.plan.formPlaceholder} onChange={(e) => setName(e.target.value)} />
      </Field>
      <p className="text-xs text-neutral-500">{t.nutrition.plan.formHint}</p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2 pt-3">
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            {t.common.cancel}
          </Button>
        )}
        <Button type="submit" className="flex-1" disabled={submitting}>
          {t.common.save}
        </Button>
      </div>
    </form>
  )
}
