import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { openThanks } from '../lib/contributors'
import { openHelp } from '../lib/help'
import { inviteFamily } from '../lib/invite'
import { openAreaNews } from './AreaNewsHost'
import { openDeparted } from './DepartedHost'
import { openMemories } from './MemoriesHost'
import { closeOverlay, dropOverlay, useOverlay } from '../lib/overlayPage'
import { allReleases, markSeen, NEW_PARAM, unseenReleases, type NewsItem } from '../lib/whatsNew'
import { HeritageIcon } from './Heritage'
import { openMyFamily } from './MyFamilyHost'

function openFeature(target: string) {
  if (target === 'family') return openMyFamily()
  if (target === 'help') return openHelp()
  if (target === 'thanks') return openThanks()
  if (target === 'invite') return inviteFamily()
  if (target === 'departed') return openDeparted()
  if (target === 'memories') return openMemories()
  if (target === 'area') return openAreaNews()
  if (target === 'news') {
    [...document.querySelectorAll<HTMLButtonElement>('.mobile-bottom-nav button, .desktop-nav button')].find((button) => button.textContent?.includes('الرئيسية'))?.click()
    window.setTimeout(() => document.querySelector('.gazette-home .gazette-add')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350)
  }
}

function Items({ items, onOpen }: { items: NewsItem[]; onOpen: (target: string) => void }) {
  return <ul className="new-items">{items.map((item) => <li key={item.title}>
    <HeritageIcon name={item.icon} /><div><strong>{item.title}</strong><p>{item.text}</p>{item.open && <button type="button" onClick={() => onOpen(item.open!)}>{item.action ?? 'افتح'}</button>}</div>
  </li>)}</ul>
}

/** Told once after an update, then kept on a page of its own. */
export default function WhatsNew() {
  const { value, target } = useOverlay(NEW_PARAM, 'new-active')
  const [fresh, setFresh] = useState<NewsItem[]>([])
  const sheet = useRef<HTMLElement>(null)

  useEffect(() => {
    const items = unseenReleases().flatMap((release) => release.items)
    if (!items.length) return
    // Wait for the home page: someone who opened a shared link came for that page.
    const timer = window.setInterval(() => {
      const quiet = document.querySelector('.app-shell.view-home') && !window.location.search && !document.querySelector('#sila-splash:not(.sila-splash-hide), [role="dialog"], .add-action-picker-layer')
      if (!quiet) return
      window.clearInterval(timer)
      setFresh(items)
    }, 1500)
    return () => window.clearInterval(timer)
  }, [])

  const showing = fresh.length > 0
  useEffect(() => {
    if (!showing) return
    markSeen()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    sheet.current?.focus()
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setFresh([]) }
    document.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', onKey) }
  }, [showing])

  return <>
    {showing && createPortal(<div className="record-edit-overlay new-overlay" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setFresh([]) }}>
      <section ref={sheet} tabIndex={-1} className="record-edit-sheet new-sheet" role="dialog" aria-modal="true" aria-label="الجديد في التطبيق">
        <div className="record-edit-heading"><div><h2>الجديد في التطبيق</h2></div><button type="button" onClick={() => setFresh([])} aria-label="إغلاق">×</button></div>
        <div className="new-scroll"><Items items={fresh} onOpen={(open) => { setFresh([]); openFeature(open) }} /></div>
        <div className="new-foot"><button className="primary" type="button" onClick={() => setFresh([])}>تمام</button></div>
      </section>
    </div>, document.body)}
    {value !== null && target && createPortal(<section className="new-screen" aria-label="ما الجديد؟">
      <header className="help-head"><HeritageIcon name="fresh" /><h1>ما الجديد؟</h1><button type="button" onClick={() => closeOverlay(NEW_PARAM)}>رجوع</button></header>
      {allReleases.map((release) => <section key={release.id}><h2>{new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${release.date}T12:00:00`))}</h2>
        <Items items={release.items} onOpen={(open) => { dropOverlay(NEW_PARAM); openFeature(open) }} /></section>)}
    </section>, target)}
  </>
}
