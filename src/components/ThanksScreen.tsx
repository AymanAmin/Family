import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { arabicCount, shortName } from '../lib/arabicText'
import { contributionLine, isNamed, isThanksScreen, loadContributors, openThanks, personsAdded, savedContributors, type Contributor, type NamedContributor } from '../lib/contributors'
import { cleanUrl, openShare } from '../share/ShareSheet'
import { HeritageIcon, Portrait } from './Heritage'

function Face({ row }: { row: Contributor }) {
  if (row.photo_url) return <span className="thanks-face"><img src={row.photo_url} alt="" loading="lazy" referrerPolicy="no-referrer" /></span>
  return <Portrait className="thanks-face" gender={row.gender} name={row.full_name ?? ''} />
}

function pressNav(label: string) {
  [...document.querySelectorAll<HTMLButtonElement>('.mobile-bottom-nav button, .desktop-nav button')]
    .find((button) => button.textContent?.includes(label))?.click()
}

/** Quiet strip at the end of the home page. Shows nothing until there is someone to thank. */
export function ThanksBand() {
  const [rows, setRows] = useState<Contributor[]>(() => savedContributors() ?? [])
  useEffect(() => { void loadContributors().then(setRows).catch((): void => undefined) }, [])
  const named = rows.filter(isNamed)
  if (!named.length) return null
  return <button className="thanks-band" type="button" onClick={openThanks}>
    <span className="thanks-band-faces" aria-hidden="true">{named.slice(0, 3).map((row) => <Face key={row.person_id} row={row} />)}</span>
    <span className="thanks-band-copy"><strong>شكرًا لمن كتبوا سجل البلد</strong><small>تعرّف على أكثر الأهالي مشاركة</small></span>
  </button>
}

export default function ThanksScreen() {
  const [active, setActive] = useState(isThanksScreen)
  const [target, setTarget] = useState<HTMLElement | null>(null)
  const [rows, setRows] = useState<Contributor[] | null>(savedContributors)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const sync = () => setActive(isThanksScreen())
    window.addEventListener('popstate', sync)
    window.addEventListener('sila:thanks', sync)
    return () => { window.removeEventListener('popstate', sync); window.removeEventListener('sila:thanks', sync) }
  }, [])

  useEffect(() => {
    if (!active) return
    document.body.classList.add('thanks-active')
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    const locate = () => setTarget(document.querySelector<HTMLElement>('.app-shell > main'))
    locate()
    const observer = new MutationObserver(locate)
    observer.observe(document.body, { childList: true, subtree: true })
    // Any other navigation leaves this page.
    const leave = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.desktop-nav button, .mobile-bottom-nav button, .brand')) return
      const url = new URL(window.location.href)
      url.searchParams.delete('screen')
      window.history.replaceState(window.history.state, '', url.toString())
      setActive(false)
    }
    document.addEventListener('click', leave, true)
    let current = true
    setFailed(false)
    loadContributors().then((next) => { if (current) setRows(next) }).catch(() => { if (current) setFailed(true) })
    return () => {
      current = false
      document.body.classList.remove('thanks-active')
      observer.disconnect()
      document.removeEventListener('click', leave, true)
    }
  }, [active])

  function openPerson(id: string) {
    const url = new URL(window.location.href)
    url.searchParams.delete('screen')
    url.hash = `/person/${id}`
    window.location.assign(url.toString())
  }

  if (!active || !target) return null
  const named = (rows ?? []).filter(isNamed)
  const unnamed = (rows ?? []).filter((row): boolean => !isNamed(row))
  const unnamedPeople = unnamed.reduce((sum, row) => sum + row.people_count, 0)
  const total = (rows ?? []).reduce((sum, row) => sum + row.people_count, 0)
  const top = named.slice(0, 3)
  const rest = named.slice(3)

  const card = (row: NamedContributor) => <button key={row.person_id} type="button" data-person-id={row.person_id} onClick={() => openPerson(row.person_id)}>
    <Face row={row} /><span><strong>{row.full_name}</strong><small>{contributionLine(row)}</small></span>
  </button>

  return createPortal(<section className="thanks-screen" aria-label="شكرًا لكم">
    <header className="thanks-head">
      <HeritageIcon name="thanks" />
      <h1>شكرًا لكم</h1>
      {total > 0 && <p>بفضلكم صار في سجل البلد {personsAdded(total)}، اسمًا بعد اسم.</p>}
    </header>
    {named.length ? <>
      <div className="thanks-top">{top.map(card)}</div>
      {rest.length > 0 && <div className="thanks-rest">{rest.map(card)}</div>}
      {unnamed.length > 0 && <div className="thanks-unnamed">
        <strong>وشكرًا لـ{arabicCount(unnamed.length, { one: 'مساهم آخر', two: 'مساهمَين آخرَين', few: 'مساهمين آخرين', many: 'مساهمًا آخر' })}{unnamedPeople > 0 && `، أضافوا ${personsAdded(unnamedPeople)}`}</strong>
        <p>لم تُربط حساباتهم بملفاتهم بعد. إذا كنت منهم فاربط حسابك ليظهر اسمك هنا.</p>
        <button type="button" onClick={() => pressNav('حسابي')}>ربط حسابي</button>
      </div>}
      <div className="thanks-actions">
        <button className="primary" type="button" onClick={() => pressNav('إضافة')}>أضف من تعرفه</button>
        <button type="button" onClick={() => openShare({
          title: 'شكرًا لكم', text: `شكرًا لمن كتبوا سجل البلد: ${named.slice(0, 5).map((row) => shortName(row.full_name)).join('، ')} وغيرهم.`,
          url: cleanUrl('#/home', { screen: 'thanks' }), fileName: 'شكرا-لكم',
          render: async () => (await import('../share/cards')).thanksCard(named, total),
        })}><HeritageIcon name="share" />مشاركة</button>
      </div>
    </> : failed ? <div className="empty-state"><strong>تعذر تحميل الأسماء الآن</strong><span>تأكد من الاتصال ثم افتح الصفحة مرة أخرى.</span></div>
      : rows ? <div className="empty-state"><strong>لا أسماء بعد</strong><span>تظهر هنا أسماء من أضافوا إلى السجل وربطوا حساباتهم بملفاتهم.</span></div>
        : <div className="directory-person-list arch-skeleton" aria-label="جارٍ التحميل"><span /><span /><span /></div>}
  </section>, target)
}
