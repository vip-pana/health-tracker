import { useEffect, useState } from 'react'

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
