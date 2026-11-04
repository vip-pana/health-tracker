import { useEffect, useRef, type ReactNode } from 'react'
import { useVisibleViewport } from '@/web/lib/viewport'

// Bottom sheet over the page (the page itself never scrolls). It sits on the visible viewport, so with the
// keyboard open it stays right above it, and the focused field is kept in view inside the sheet.
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const vp = useVisibleViewport()
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = document.activeElement
    if (el instanceof HTMLElement && panel.current?.contains(el)) el.scrollIntoView({ block: 'nearest' })
  }, [vp.height])
  return (
    <div className="fixed inset-x-0 z-30 flex items-end bg-black/60" style={{ top: vp.top, height: vp.height }} onClick={onClose}>
      <div
        ref={panel}
        className="mx-auto max-h-[85%] w-full max-w-xl space-y-3 overflow-y-auto rounded-t-3xl bg-neutral-50 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-sm text-neutral-600"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-extrabold text-neutral-900 uppercase">{title}</h2>
          <button type="button" className="rounded-full bg-neutral-100 px-3 py-1.5 text-xs font-bold uppercase" onClick={onClose}>
            Chiudi
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
