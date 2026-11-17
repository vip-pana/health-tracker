import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useVisibleViewport } from '@/web/lib/viewport'
import { t } from '@/web/lib/i18n'

// Bottom sheet over the page (the page itself never scrolls). It sits on the visible viewport, so with the
// keyboard open it stays right above it, and the focused field is kept in view inside the sheet.
// It slides in; Chiudi and the backdrop slide it out first and call onClose when that ends (a parent that
// closes it by itself, e.g. after saving, just unmounts it).
// Rendered into the root layout's element (the first [data-section]: it carries the area's accent and has
// no transform), not where it is used: inside a transformed ancestor (a list row scales while pressed)
// `fixed` would be relative to that ancestor, and the backdrop would start at the row, not cover the screen.
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const vp = useVisibleViewport()
  const panel = useRef<HTMLDivElement>(null)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    const el = document.activeElement
    if (el instanceof HTMLElement && panel.current?.contains(el)) el.scrollIntoView({ block: 'nearest' })
  }, [vp.height])
  const close = () => setLeaving(true)
  return createPortal(
    <div
      className={`fixed inset-x-0 z-30 flex items-end bg-black/60 ${leaving ? 'backdrop-out' : 'backdrop-in'}`}
      style={{ top: vp.top, height: vp.height }}
      onClick={close}
    >
      <div
        ref={panel}
        className={`mx-auto max-h-[85%] w-full max-w-xl space-y-3 overflow-y-auto rounded-t-3xl bg-neutral-50 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-sm text-neutral-600 ${leaving ? 'sheet-out' : 'sheet-in'}`}
        onClick={(e) => e.stopPropagation()}
        onAnimationEnd={(e) => {
          if (leaving && e.target === e.currentTarget) onClose()
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-extrabold text-neutral-900 uppercase">{title}</h2>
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
