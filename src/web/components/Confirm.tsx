import { useSyncExternalStore } from 'react'
import { t } from '@/web/lib/i18n'

/*
  In-app confirmation instead of the browser's confirm(): `ask(title)` resolves to
  true/false once the person picks. One <ConfirmHost /> in the root layout renders it.
*/

type Request = { title: string; message?: string; confirmLabel: string; danger: boolean; resolve: (ok: boolean) => void }

let current: Request | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function ask(title: string, opts: { message?: string; confirmLabel?: string; danger?: boolean } = {}) {
  current?.resolve(false)
  return new Promise<boolean>((resolve) => {
    current = { title, message: opts.message, confirmLabel: opts.confirmLabel ?? t.common.delete, danger: opts.danger ?? true, resolve }
    emit()
  })
}

function settle(ok: boolean) {
  const r = current
  current = null
  emit()
  r?.resolve(ok)
}

export function ConfirmHost() {
  const req = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
  if (!req) return null
  return (
    <div className="fixed inset-0 z-50 flex backdrop-in items-end bg-black/60" onClick={() => settle(false)}>
      <div
        role="alertdialog"
        aria-label={req.title}
        className="mx-auto w-full max-w-xl sheet-in space-y-4 rounded-t-3xl bg-neutral-50 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-1">
          <p className="font-display text-3xl leading-none font-extrabold text-neutral-900 uppercase">{req.title}</p>
          {req.message && <p className="text-sm text-neutral-600">{req.message}</p>}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="rounded-full bg-neutral-100 py-3.5 text-sm font-bold tracking-wide uppercase" onClick={() => settle(false)}>
            {t.common.cancel}
          </button>
          <button
            type="button"
            autoFocus
            className={
              req.danger
                ? 'rounded-full bg-red-600 py-3.5 text-sm font-bold tracking-wide text-black uppercase'
                : 'rounded-full bg-accent-600 py-3.5 text-sm font-bold tracking-wide text-white uppercase'
            }
            onClick={() => settle(true)}
          >
            {req.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
