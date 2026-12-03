import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { t } from '@/web/lib/i18n'

// A big glass card over most of the screen, for announcements (Novità) rather than tasks (those are a
// Sheet). It stays until the user taps Chiudi (the big button at the bottom; the backdrop does nothing),
// plays its exit animation before onClose, and is rendered into the root layout's element (the area's
// accent, no transformed ancestor). The content scrolls inside it when it is long.
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const [leaving, setLeaving] = useState(false)
  return createPortal(
    <div
      className={`fixed inset-0 z-30 flex items-center justify-center bg-black/50 px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] ${leaving ? 'backdrop-out' : 'backdrop-in'}`}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex h-full max-h-[48rem] w-full max-w-xl flex-col rounded-[2rem] p-6 glass-sheet ${leaving ? 'modal-out' : 'modal-in'}`}
        onAnimationEnd={(e) => {
          if (leaving && e.target === e.currentTarget) onClose()
        }}
      >
        <h2 className="shrink-0 font-display text-5xl leading-none font-extrabold text-neutral-900 uppercase">{title}</h2>
        <div className="-mx-6 mt-5 min-h-0 flex-1 overflow-y-auto px-6">{children}</div>
        <button
          type="button"
          className="mt-5 w-full shrink-0 rounded-full bg-accent-600 py-4 text-sm font-bold tracking-wide text-white uppercase transition active:scale-[0.98]"
          onClick={() => setLeaving(true)}
        >
          {t.common.close}
        </button>
      </div>
    </div>,
    document.querySelector('[data-section]') ?? document.body,
  )
}
