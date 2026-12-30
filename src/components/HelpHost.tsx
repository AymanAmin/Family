import { lazy, Suspense, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { dropHelp, HELP_EVENT, helpTopic, type HelpTopic } from '../lib/help'

const HelpScreen = lazy(() => import('./HelpScreen'))

/** Shows the help page over whatever screen is open, so a half-filled form is still there on return. */
export default function HelpHost() {
  const [topic, setTopic] = useState<HelpTopic | null>(helpTopic)
  const [target, setTarget] = useState<HTMLElement | null>(null)
  const active = topic !== null

  useEffect(() => {
    const sync = () => setTopic(helpTopic())
    window.addEventListener('popstate', sync)
    window.addEventListener(HELP_EVENT, sync)
    return () => { window.removeEventListener('popstate', sync); window.removeEventListener(HELP_EVENT, sync) }
  }, [])

  useEffect(() => {
    if (!active) return
    const scrollBefore = window.scrollY
    const screenBefore = window.location.hash
    document.body.classList.add('help-active')
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    const locate = () => setTarget(document.querySelector<HTMLElement>('.app-shell > main'))
    locate()
    const observer = new MutationObserver(locate)
    observer.observe(document.body, { childList: true, subtree: true })
    const leave = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('.desktop-nav button, .mobile-bottom-nav button, .brand')) dropHelp()
    }
    // On window, so it runs before the add menu's own capture listener on document.
    window.addEventListener('click', leave, true)
    return () => {
      document.body.classList.remove('help-active')
      observer.disconnect()
      window.removeEventListener('click', leave, true)
      // The app scrolls to the top on every step back; return to where the reader was, once it has.
      const goBack = () => { if (window.location.hash === screenBefore && helpTopic() === null) window.scrollTo({ top: scrollBefore, left: 0, behavior: 'auto' }) }
      goBack()
      window.setTimeout(goBack, 60)
      window.setTimeout(goBack, 200)
    }
  }, [active])

  if (!topic || !target) return null
  return createPortal(<Suspense fallback={<section className="help-screen" aria-label="جارٍ التحميل" />}><HelpScreen topic={topic} /></Suspense>, target)
}
