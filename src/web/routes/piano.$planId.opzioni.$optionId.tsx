import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { ItemsEditor, rowMacros, rowsFromItems, rowsValid } from '@/web/components/ItemsEditor'
import { Button, Field, Input, Loading, Macros } from '@/web/components/ui'
import { sumMacros } from '@/shared/nutrition'
import { useDeleteOption, useDuplicateOption, usePlan, useSaveOption, type PlanOption } from '@/web/lib/plans'
import { ask } from '@/web/components/Confirm'
import { Prep } from '@/web/components/Prep'
import { t } from '@/web/lib/i18n'

export const Route = createFileRoute('/piano/$planId/opzioni/$optionId')({ component: OptionPage })

function OptionPage() {
  const { planId, optionId } = Route.useParams()
  const { data, isLoading } = usePlan(Number(planId))
  const option = data?.slots.flatMap((s) => s.options).find((o) => o.id === Number(optionId))

  if (isLoading) return <Loading />
  if (!option) return <p className="text-sm text-red-600">{t.nutrition.plan.optionNotFound}</p>
  return <OptionEditor key={option.id} option={option} planId={planId} />
}

function OptionEditor({ option, planId }: { option: PlanOption; planId: string }) {
  const navigate = useNavigate()
  const [name, setName] = useState(option.name)
  const [rows, setRows] = useState(() => rowsFromItems(option.items))
  const save = useSaveOption(option.id)
  const duplicate = useDuplicateOption()
  const remove = useDeleteOption()
  const back = () => navigate({ to: '/piano/$planId', params: { planId: planId } })

  const totals = sumMacros(rows.map(rowMacros))
  // An empty option is allowed while building the plan.
  const valid = name.trim() && (rows.length === 0 || rowsValid(rows))

  return (
    <section className="space-y-5">
      <Link to="/piano/$planId" params={{ planId: planId }} className="text-sm text-neutral-500">
        {t.nutrition.plan.back} · {t.labels.slots[option.mealSlot]}
      </Link>
      <Field label={t.nutrition.plan.optionName}>
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </Field>

      <div className="rounded-2xl bg-neutral-50 p-4">
        <Macros {...totals} />
      </div>

      <ItemsEditor rows={rows} onChange={setRows} />

      <Prep text={option.prep} />

      {save.error && <p className="text-sm text-red-600">{save.error.message}</p>}
      <Button
        className="w-full"
        disabled={!valid || save.isPending}
        onClick={() => save.mutate({ name: name.trim(), items: rows.map((r) => ({ productId: r.productId, quantity: r.quantity! })) }, { onSuccess: back })}
      >
        {t.common.save}
      </Button>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          className="flex-1"
          disabled={duplicate.isPending}
          onClick={() =>
            duplicate.mutate(option.id, {
              onSuccess: (o) => navigate({ to: '/piano/$planId/opzioni/$optionId', params: { planId: String(o.planId), optionId: String(o.id) } }),
            })
          }
        >
          {t.nutrition.plan.duplicate}
        </Button>
        <Button
          variant="danger"
          className="flex-1"
          disabled={remove.isPending}
          onClick={() =>
            ask(t.nutrition.deleteAsk(option.name)).then((ok) => {
              if (!ok) return
              back()
              remove.mutate(option.id)
            })
          }
        >
          {t.common.delete}
        </Button>
      </div>
    </section>
  )
}
