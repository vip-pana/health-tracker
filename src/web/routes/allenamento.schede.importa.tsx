import { Link, createFileRoute } from '@tanstack/react-router'
import { ImportFlow } from '@/web/components/ImportFlow'
import { t } from '@/web/lib/i18n'

export const Route = createFileRoute('/allenamento/schede/importa')({ component: ImportPage })

// The trainer's program, from a PDF, photos or pasted text (components/ImportFlow.tsx).
function ImportPage() {
  return (
    <ImportFlow
      kind="program"
      back={
        <Link to="/allenamento/schede" className="shrink-0 rounded-full bg-neutral-100 px-4 py-2 text-xs font-bold tracking-wide uppercase">
          {t.training.import.back}
        </Link>
      }
    />
  )
}
