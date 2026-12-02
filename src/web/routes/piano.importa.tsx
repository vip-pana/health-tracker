import { Link, createFileRoute } from '@tanstack/react-router'
import { ImportFlow } from '@/web/components/ImportFlow'
import { t } from '@/web/lib/i18n'

export const Route = createFileRoute('/piano/importa')({ component: ImportPage })

// The nutritionist's meal plan, from a PDF, photos or pasted text, as the trainer's program (components/ImportFlow.tsx).
function ImportPage() {
  return (
    <ImportFlow
      kind="plan"
      back={
        <Link to="/piano" className="shrink-0 rounded-full bg-neutral-100 px-4 py-2 text-xs font-bold tracking-wide uppercase">
          {t.nutrition.importPlan.back}
        </Link>
      }
    />
  )
}
