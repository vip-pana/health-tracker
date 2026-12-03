import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { t } from '@/web/lib/i18n'

// A glass card in the middle of the screen, for announcements (Novità) rather than tasks (those are a
// Sheet). Like a Sheet: it closes only from its Chiudi or the backdrop, playing its exit animation before
// onClose, and is rendered into the root layout's element (the area's accent, no transformed ancestor).
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const [leaving, setLeaving] = useState(false)
  const close = () => setLeaving(true)
  return createPortal(
    <div
      className={`fixed inset-0 z-30 flex items-center justify-center bg-black/50 p-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] ${leaving ? 'backdrop-out' : 'backdrop-in'}`}
      onClick={close}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`max-h-full w-full max-w-sm space-y-4 overflow-y-auto rounded-3xl p-5 text-sm text-neutral-600 glass-sheet ${leaving ? 'modal-out' : 'modal-in'}`}
        onClick={(e) => e.stopPropagation()}
        onAnimationEnd={(e) => {
          if (leaving && e.target === e.currentTarget) onClose()
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-3xl leading-none font-extrabold text-neutral-900 uppercase">{title}</h2>
          <button type="button" className="rounded-full bg-neutral-100 px-3 py-1.5 text-xs font-bold uppercase" onClick={close}>
            {t.common.close}
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.querySelector('[data-section]') ?? document.body,
  )
}
