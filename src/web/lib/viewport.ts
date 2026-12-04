import { useEffect, useState } from 'react'

/*
  App-wide: iOS can leave the page scrolled a few points past its end (after the keyboard closes, or a
  bounce that does not settle), and the fixed bottom bar then floats above the screen's edge until the
  next touch. Whenever nothing is being typed into, put the page back within its bounds.
*/
export function keepViewportSettled() {
  const vv = window.visualViewport
  const typing = () => {
    const el = document.activeElement
    return el instanceof HTMLElement && (el.isContentEditable || el.matches('input, textarea, select'))
  }
  const settle = () => {
    if (typing() || (vv && Math.abs(vv.scale - 1) > 0.01)) return // keyboard up, or the user zoomed in
    const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
    if (window.scrollY > max || window.scrollY < 0 || (vv?.offsetTop ?? 0) > 0.5) window.scrollTo(window.scrollX, Math.min(Math.max(0, window.scrollY), max))
  }
  // The keyboard and the bounce animate: check again once they are over.
  const later = () => {
    setTimeout(settle, 120)
    setTimeout(settle, 450)
  }
  vv?.addEventListener('resize', later)
  window.addEventListener('focusout', later)
  window.addEventListener('scrollend', settle)
  window.addEventListener('pageshow', later)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && later())
}

/*
  The *visible* viewport (above the on-screen keyboard). iOS does not shrink 100dvh for the keyboard:
  it scrolls the page to reveal the focused input and, once the keyboard closes, may leave it scrolled,
  so fixed layers end up offset and taps land in the wrong place. While this hook is mounted the page
  cannot scroll, the caller sizes its fixed layer to { top, height }, and the page goes back to where it
  was when the keyboard closes.
*/
export function useVisibleViewport() {
  const read = () => ({ height: window.visualViewport?.height ?? window.innerHeight, top: window.visualViewport?.offsetTop ?? 0 })
  const [vp, setVp] = useState(read)
  useEffect(() => {
    const vv = window.visualViewport
    const scrollY = window.scrollY
    const update = () => {
      setVp(read())
      // Keyboard closed: undo the scroll iOS made to reveal the input.
      if (vv && vv.height >= window.innerHeight - 1 && window.scrollY !== scrollY) window.scrollTo(0, scrollY)
    }
    vv?.addEventListener('resize', update)
    vv?.addEventListener('scroll', update)
    const html = document.documentElement
    const previous = html.style.overflow
    html.style.overflow = 'hidden'
    return () => {
      vv?.removeEventListener('resize', update)
      vv?.removeEventListener('scroll', update)
      html.style.overflow = previous
      window.scrollTo(0, scrollY)
    }
  }, [])
  return vp
}
