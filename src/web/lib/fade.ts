import { useEffect, useState, type CSSProperties } from 'react'

const FADE: CSSProperties = { maskImage: 'linear-gradient(to bottom, #000 calc(100% - 2rem), transparent)' }

/*
  A list that scrolls inside a card shows there is more below: its bottom edge fades out while
  content is hidden there, and stops fading once the end is reached. `content` changes when the
  rows do (a new day, version or place), so the check runs again. Use: `const [list, fade] = useFadeBelow(…)`, then `ref={list} style={fade}`.
*/
export function useFadeBelow<T extends HTMLElement>(content: string) {
  const [el, setEl] = useState<T | null>(null)
  const [more, setMore] = useState(false)
  useEffect(() => {
    if (!el) return
    const check = () => setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 4)
    check()
    const observer = new ResizeObserver(check)
    observer.observe(el)
    for (const child of el.children) observer.observe(child)
    el.addEventListener('scroll', check, { passive: true })
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', check)
    }
  }, [el, content])
  return [setEl, more ? FADE : undefined] as const
}
