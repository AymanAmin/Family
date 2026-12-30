import { useEffect, useState } from 'react'

const CHANGED = 'sila:overlay'
const read = (param: string) => new URL(window.location.href).searchParams.get(param)

/** Opens a full page over the current screen, kept in the address so back and refresh both work. */
export function openOverlay(param: string, value: string) {
  const url = new URL(window.location.href)
  url.searchParams.set(param, value)
  const state = window.history.state && typeof window.history.state === 'object' ? window.history.state : {}
  const depth = typeof state.__familyDepth === 'number' ? state.__familyDepth : 0
  window.history.pushState({ ...state, __familyApp: true, __familyDepth: depth + 1, __familyScrollY: 0, __silaOverlay: param }, '', url.toString())
  window.dispatchEvent(new Event(CHANGED))
}

/** Removes the page without moving in history, for when another screen is about to open. */
export function dropOverlay(param: string) {
  const url = new URL(window.location.href)
  url.searchParams.delete(param)
  window.history.replaceState(window.history.state, '', url.toString())
  window.dispatchEvent(new Event(CHANGED))
}

export function closeOverlay(param: string) {
  if (window.history.state?.__silaOverlay === param) window.history.back()
  else dropOverlay(param)
}

/** The value in the address, and where to draw the page. The screen underneath stays mounted. */
export function useOverlay(param: string, bodyClass: string): { value: string | null; target: HTMLElement | null } {
  const [value, setValue] = useState(() => read(param))
  const [target, setTarget] = useState<HTMLElement | null>(null)
  const active = value !== null

  useEffect(() => {
    const sync = () => setValue(read(param))
    window.addEventListener('popstate', sync)
    window.addEventListener(CHANGED, sync)
    return () => { window.removeEventListener('popstate', sync); window.removeEventListener(CHANGED, sync) }
  }, [param])

  useEffect(() => {
    if (!active) return
    const scrollBefore = window.scrollY
    const screenBefore = window.location.hash
    document.body.classList.add(bodyClass)
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    const locate = () => setTarget(document.querySelector<HTMLElement>('.app-shell > main'))
    locate()
    const observer = new MutationObserver(locate)
    observer.observe(document.body, { childList: true, subtree: true })
    const leave = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('.desktop-nav button, .mobile-bottom-nav button, .brand')) dropOverlay(param)
    }
    // On window, so it runs before the add menu's own capture listener on document.
    window.addEventListener('click', leave, true)
    return () => {
      document.body.classList.remove(bodyClass)
      observer.disconnect()
      window.removeEventListener('click', leave, true)
      // The app scrolls to the top on every step back; return to where the reader was, once it has.
      const goBack = () => { if (window.location.hash === screenBefore && read(param) === null) window.scrollTo({ top: scrollBefore, left: 0, behavior: 'auto' }) }
      goBack()
      window.setTimeout(goBack, 60)
      window.setTimeout(goBack, 200)
    }
  }, [active, bodyClass, param])

  return { value, target: active ? target : null }
}
