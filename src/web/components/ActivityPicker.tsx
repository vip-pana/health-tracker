import { Sheet } from './Sheet'
import { ACTIVITIES, type ActivityId } from '@/shared/training'

// "Sessione libera": what are you doing? Each tile starts a session of that kind. Also the first
// step of "Registra attività" (something done outside the app), with its own title and hint.
export function ActivityPicker({
  onPick,
  onClose,
  disabled,
  title = 'Cosa fai oggi?',
  hint = 'Corsa, camminata, bici e corda registrano minuti e km; le altre solo il tempo. Le kcal si stimano da attività, durata e fatica.',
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
        {ACTIVITIES.map((a) => (
          <button
            key={a.id}
            type="button"
            disabled={disabled}
            onClick={() => onPick(a.id)}
            className="flex flex-col items-center gap-1.5 rounded-2xl bg-neutral-100 px-2 py-3 text-center active:bg-neutral-200 disabled:opacity-40"
          >
            <span className="text-3xl leading-none" aria-hidden>
              {a.icon}
            </span>
            <span className="text-xs leading-tight font-semibold text-neutral-900">{a.label}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-neutral-500">{hint}</p>
    </Sheet>
  )
}
