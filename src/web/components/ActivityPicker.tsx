import { Sheet } from './Sheet'
import { PICKABLE_ACTIVITIES, type ActivityId } from '@/shared/training'
import { t } from '@/web/lib/i18n'
import { ActivityIcon } from './icons'

// "Sessione libera": what are you doing? Each tile starts a session of that kind. Also the first
// step of "Registra attività" (something done outside the app), with its own title and hint.
export function ActivityPicker({
  onPick,
  onClose,
  disabled,
  title = t.training.picker.title,
  hint = t.training.picker.hint,
}: {
  onPick: (id: ActivityId) => void
  onClose: () => void
  disabled?: boolean
  title?: string
  hint?: string
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="grid grid-cols-3 gap-2">
        {PICKABLE_ACTIVITIES.map((a) => (
          <button
            key={a.id}
            type="button"
            disabled={disabled}
            onClick={() => onPick(a.id)}
            className="flex flex-col items-center gap-1.5 rounded-2xl bg-neutral-100 px-2 py-3 text-center active:bg-neutral-200 disabled:opacity-40"
          >
            <ActivityIcon id={a.id} className="size-8 text-accent-700" />
            <span className="text-xs leading-tight font-semibold text-neutral-900">{t.labels.activities[a.id]}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-neutral-500">{hint}</p>
    </Sheet>
  )
}
