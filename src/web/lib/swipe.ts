import { useRef, type TouchEvent } from 'react'

/*
  A horizontal swipe on an element: `onSwipe(1)` when pulled to the left (next), `onSwipe(-1)` to the
  right (previous). Mostly-vertical moves are left alone, so lists inside keep scrolling. Touches that
  start in a portal (a Sheet opened from inside) bubble through React too: those are ignored.
*/
const MIN_DX = 56

export function useSwipe(onSwipe: (direction: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number } | null>(null)
  return {
    onTouchStart: (e: TouchEvent) => {
      const touch = e.touches[0]
      start.current = touch && e.touches.length === 1 && e.currentTarget.contains(e.target as Node) ? { x: touch.clientX, y: touch.clientY } : null
    },
    onTouchEnd: (e: TouchEvent) => {
      const from = start.current
      const touch = e.changedTouches[0]
      start.current = null
      if (!from || !touch) return
      const dx = touch.clientX - from.x
      const dy = touch.clientY - from.y
      if (Math.abs(dx) >= MIN_DX && Math.abs(dx) > 1.5 * Math.abs(dy)) onSwipe(dx < 0 ? 1 : -1)
    },
  }
}
