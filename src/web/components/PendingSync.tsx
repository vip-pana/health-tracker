import { useOutbox } from '@/web/lib/offline'
import { t } from '@/web/lib/i18n'

// Workout changes made with no connection and not sent yet (lib/offline.ts): said once, quietly.
export function PendingSync({ className = '' }: { className?: string }) {
  const { pending } = useOutbox()
  if (!pending) return null
  return (
    <p className={`flex items-center gap-2 text-xs text-neutral-500 ${className}`}>
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-amber-500" />
      {t.training.offline.pending}
    </p>
  )
}
