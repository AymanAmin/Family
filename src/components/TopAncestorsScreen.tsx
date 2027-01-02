import { useCallback, useEffect, useMemo, useState } from 'react'
import { readSaved, save } from '../lib/savedData'
import { HeritageIcon, Portrait } from './Heritage'
import { createPortal } from 'react-dom'
import { ELDER_GENERATIONS, ELDER_RULE, isElder } from '../lib/topAncestors'
import { supabase } from '../lib/supabase'
import { normalizeArabicSearch } from '../lib/arabicSearch'

type Gender = 'male' | 'female' | null

type RelativeRef = {
  person_id: string
  full_name: string
  gender: Gender
  photo_url?: string | null
}

type TopAncestor = {
  root_person_id: string
  root_name: string
  root_gender: Gender
  photo_url: string | null
  lineage_id: string | null
  lineage_name: string
  descendant_count: number
  max_depth: number
  direct_children_count: number
  spouses: RelativeRef[] | null
  branches: RelativeRef[] | null
}

type SortMode = 'descendants' | 'generations' | 'name'

function isAncestorsScreen() {
  if (typeof window === 'undefined') return false
  return new URL(window.location.href).searchParams.get('screen') === 'ancestors'
}

function safePeople(value: RelativeRef[] | null | undefined) {
  return Array.isArray(value) ? value : []
}

function avatar(person: Pick<RelativeRef, 'full_name' | 'photo_url'> & { gender?: Gender }, className: string) {
  if (person.photo_url) {
    return <span className={className}><img src={person.photo_url} alt="" loading="lazy" referrerPolicy="no-referrer" /></span>
  }
  return <Portrait className={className} gender={person.gender} name={person.full_name} />
}

const SHOWN = 8
const generations = (count: number) => count === 1 ? 'جيل واحد' : count === 2 ? 'جيلان' : count <= 10 ? `${count} أجيال` : `${count} جيلًا`

/** The stepped, decorated gateway of a Nubian house; the family's elder stands in its arch. */
function Gate({ wall, trim, dots }: { wall: string; trim: string; dots: string }) {
  return <svg viewBox="0 0 100 124" aria-hidden="true">
    <path d="M0 124V26H14V17H28V8H72V17H86V26H100V124Z" fill={wall} />
    {[0, 1, 2, 3, 4].map((step) => <path key={step} d={`M${29 + step * 8.4} 22l4.200 -8 4.200 8Z`} fill={trim} />)}
    <path d="M8 124V72a42 42 0 0 1 84 0V124Z" fill={trim} opacity=".28" />
    <circle cx="9" cy="37" r="4" fill={dots} /><circle cx="91" cy="37" r="4" fill={dots} />
  </svg>
}
const WALLS = [
  { wall: '#E9B04A', trim: '#A1481A', dots: '#FFFAF0' },
  { wall: '#FFFAF0', trim: '#1F6F8F', dots: '#C4602B' },
  { wall: '#C4602B', trim: '#FFFAF0', dots: '#E9B04A' },
]

/** One triangle of the wall relief for every recorded generation. */
function Relief({ count }: { count: number }) {
  const shown = Math.min(count, 12)
  return <svg className="elder-relief" viewBox={`0 0 ${shown * 13} 11`} style={{ width: shown * 13 }} aria-hidden="true">
    {Array.from({ length: shown }, (_, index) => <path key={index} className={index % 2 ? 'is-odd' : ''} d={`M${index * 13 + 1} 11l5.500 -10 5.500 10Z`} />)}
  </svg>
}

export default function TopAncestorsScreen() {
  const [active, setActive] = useState(isAncestorsScreen)
  const [mainTarget, setMainTarget] = useState<HTMLElement | null>(null)
  const [desktopNavTarget, setDesktopNavTarget] = useState<HTMLElement | null>(null)
  const [homeStatsTarget, setHomeStatsTarget] = useState<HTMLElement | null>(null)
  const [ancestors, setAncestors] = useState<TopAncestor[]>([])
  const [loading, setLoading] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [sortMode, setSortMode] = useState<SortMode>('descendants')
  const [openId, setOpenId] = useState('')
  const [allChildrenOf, setAllChildrenOf] = useState('')

  const locateTargets = useCallback(() => {
    setMainTarget(document.querySelector<HTMLElement>('.app-shell > main'))
    setDesktopNavTarget(document.querySelector<HTMLElement>('.desktop-nav'))
    setHomeStatsTarget(document.querySelector<HTMLElement>('.unified-home-stats'))
  }, [])

  useEffect(() => {
    locateTargets()
    const observer = new MutationObserver(locateTargets)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [locateTargets])

  useEffect(() => {
    const sync = () => setActive(isAncestorsScreen())
    const syncDirection = (event: Event) => {
      const detail = (event as CustomEvent<{ direction?: string }>).detail
      if (detail?.direction === 'forward' && isAncestorsScreen()) setLoaded(false)
    }
    window.addEventListener('popstate', sync)
    window.addEventListener('sila:history-navigation', syncDirection as EventListener)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('sila:history-navigation', syncDirection as EventListener)
    }
  }, [])

  useEffect(() => {
    document.body.classList.toggle('top-ancestors-active', active)
    if (active) window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    return () => document.body.classList.remove('top-ancestors-active')
  }, [active])

  useEffect(() => {
    function leaveAncestorsForNormalNavigation(event: MouseEvent) {
      if (!active) return
      const target = event.target
      if (!(target instanceof Element)) return
      const navButton = target.closest('.desktop-nav button, .mobile-bottom-nav button, .brand')
      if (!navButton || navButton.classList.contains('top-ancestors-nav-button')) return
      const url = new URL(window.location.href)
      url.searchParams.delete('screen')
      window.history.replaceState(window.history.state, '', url.toString())
      setActive(false)
    }

    document.addEventListener('click', leaveAncestorsForNormalNavigation, true)
    return () => document.removeEventListener('click', leaveAncestorsForNormalNavigation, true)
  }, [active])

  const loadAncestors = useCallback(async () => {
    if (!supabase) {
      setMessage('تعذر الاتصال بقاعدة بيانات المنصة.')
      setLoaded(true)
      return
    }

    const saved = readSaved<TopAncestor[]>('ancestors')
    if (saved) setAncestors(saved.filter(isElder))
    setLoading(!saved)
    setMessage('')
    const { data, error } = await supabase.rpc('get_public_top_ancestors')
    setLoading(false)
    setLoaded(true)

    if (error) {
      if (saved) return
      setAncestors([])
      setMessage('تعذر تحميل الأجداد الأعلى الآن. أعد المحاولة بعد تحديث الصفحة.')
      return
    }

    const elders = ((data ?? []) as TopAncestor[]).filter(isElder)
    setAncestors(elders)
    save('ancestors', elders)
  }, [])

  useEffect(() => {
    if (!active || loaded || loading) return
    void loadAncestors()
  }, [active, loaded, loading, loadAncestors])

  useEffect(() => {
    const url = new URL(window.location.href)
    const requestedPersonId = url.searchParams.get('ancestorTree')?.trim()
    if (!requestedPersonId || !window.location.hash.startsWith(`#/person/${requestedPersonId}`)) return

    let attempts = 0
    const timer = window.setInterval(() => {
      attempts += 1
      const personPageReady = Boolean(document.querySelector('.detail-page'))
      const treeButton = [...document.querySelectorAll<HTMLButtonElement>('.desktop-nav button')]
        .find((button) => button.textContent?.includes('شجرة العائلة'))

      if (personPageReady && treeButton) {
        window.clearInterval(timer)
        treeButton.click()
        const cleanUrl = new URL(window.location.href)
        cleanUrl.searchParams.delete('ancestorTree')
        cleanUrl.searchParams.delete('screen')
        window.history.replaceState(window.history.state, '', cleanUrl.toString())
        return
      }

      if (attempts >= 50) {
        window.clearInterval(timer)
        const cleanUrl = new URL(window.location.href)
        cleanUrl.searchParams.delete('ancestorTree')
        window.history.replaceState(window.history.state, '', cleanUrl.toString())
      }
    }, 120)

    return () => window.clearInterval(timer)
  }, [])

  function openScreen() {
    const url = new URL(window.location.href)
    url.searchParams.set('screen', 'ancestors')
    url.searchParams.delete('ancestorTree')
    const current = window.history.state && typeof window.history.state === 'object' ? window.history.state : {}
    const depth = typeof current.__familyDepth === 'number' ? current.__familyDepth : 0
    window.history.pushState({ ...current, __familyApp: true, __familyDepth: depth + 1, __familyScrollY: 0 }, '', url.toString())
    setLoaded(false)
    setActive(true)
  }

  function closeScreen() {
    const state = window.history.state && typeof window.history.state === 'object' ? window.history.state : {}
    if (typeof state.__familyDepth === 'number' && state.__familyDepth > 0) {
      window.history.back()
      return
    }
    const url = new URL(window.location.href)
    url.searchParams.delete('screen')
    window.history.replaceState(window.history.state, '', url.toString())
    setActive(false)
  }

  function openPerson(personId: string) {
    const url = new URL(window.location.href)
    url.searchParams.delete('screen')
    url.searchParams.delete('ancestorTree')
    url.hash = `/person/${personId}`
    window.location.assign(url.toString())
  }

  function openTree(personId: string) {
    const url = new URL(window.location.href)
    url.searchParams.delete('screen')
    url.searchParams.set('ancestorTree', personId)
    url.hash = `/person/${personId}`
    window.location.assign(url.toString())
  }

  const visibleAncestors = useMemo(() => {
    const term = normalizeArabicSearch(search)
    const filtered = ancestors.filter((ancestor) => {
      if (!term) return true
      const names = [
        ancestor.root_name,
        ancestor.lineage_name,
        ...safePeople(ancestor.spouses).map((person) => person.full_name),
        ...safePeople(ancestor.branches).map((person) => person.full_name),
      ].join(' ')
      return normalizeArabicSearch(names).includes(term)
    })

    return [...filtered].sort((a, b) => {
      if (sortMode === 'name') return a.root_name.localeCompare(b.root_name, 'ar')
      if (sortMode === 'generations') return b.max_depth - a.max_depth || b.descendant_count - a.descendant_count
      return b.descendant_count - a.descendant_count || b.max_depth - a.max_depth
    })
  }, [ancestors, search, sortMode])

  // The three largest families, the largest in the middle.
  const largest = useMemo(() => [...ancestors].sort((a, b) => b.descendant_count - a.descendant_count).slice(0, 3), [ancestors])
  const gates = largest.length === 3 ? [largest[1], largest[0], largest[2]] : []

  function showElder(id: string) {
    setSearch('')
    setOpenId(id)
    window.setTimeout(() => document.getElementById(`elder-${id}`)?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 60)
  }

  const desktopLauncher = desktopNavTarget ? createPortal(
    <button type="button" className={`top-ancestors-nav-button ${active ? 'active' : ''}`} onClick={openScreen}>الأجداد الأعلى</button>,
    desktopNavTarget,
  ) : null

  const homeLauncher = homeStatsTarget ? createPortal(
    <button className="service-tile top-ancestors-home-tile" type="button" onClick={openScreen}>
      <span className="service-icon">ج</span>
      <span><strong>الأجداد الأعلى</strong><small>كبار العائلات وفروعها</small></span>
    </button>,
    homeStatsTarget,
  ) : null

  const screen = active && mainTarget ? createPortal(
    <section className="elders-screen" aria-label="الأجداد الأعلى">
      <header className="elders-hero">
        <div className="elders-top">
          <button type="button" onClick={closeScreen} aria-label="رجوع"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></button>
          <div><h1>الأجداد الأعلى</h1><p>{ancestors.length ? `${ancestors.length}${ancestors.length <= 10 ? ' أجداد' : ' جدًا'} تبدأ منهم عائلات البلد` : 'من تبدأ منهم عائلات البلد'}</p></div>
        </div>
        {gates.length > 0 && <div className="elders-gates" role="group" aria-label="أكبر ثلاث عائلات">
          {gates.map((ancestor, index) => <button type="button" key={ancestor.root_person_id} onClick={() => showElder(ancestor.root_person_id)}>
            <span className="elder-gate"><Gate {...WALLS[index]} />{avatar({ full_name: ancestor.root_name, photo_url: ancestor.photo_url, gender: ancestor.root_gender }, 'elder-gate-face')}</span>
            <strong>{ancestor.root_name}</strong><small>{ancestor.descendant_count} من الذرية</small>
          </button>)}
        </div>}
        <svg className="elders-wave" viewBox="0 0 400 16" preserveAspectRatio="none" aria-hidden="true"><path className="is-back" d="M0 7q25-9 50 0t50 0 50 0 50 0 50 0 50 0 50 0 50 0V16H0Z" /><path d="M0 11q25 7 50 0t50 0 50 0 50 0 50 0 50 0 50 0 50 0V16H0Z" /></svg>
      </header>

      <div className="elders-body">
        <input className="elders-search" type="search" value={search} aria-label="ابحث في الأجداد" onChange={(event) => setSearch(event.target.value)} placeholder="اسم الجد أو أحد أبنائه" />
        <div className="elders-sort" role="group" aria-label="الترتيب">
          {([['descendants', 'الأكثر ذرية'], ['generations', 'الأكثر أجيالًا'], ['name', 'الاسم']] as const).map(([mode, label]) => <button key={mode} type="button" aria-pressed={sortMode === mode} onClick={() => setSortMode(mode)}>{label}</button>)}
        </div>

        {!message && <p className="elders-rule">{ELDER_RULE}</p>}

        {message ? <div className="elders-note" role="alert"><p>{message}</p><button type="button" disabled={loading} onClick={() => void loadAncestors()}>أعد المحاولة</button></div>
          : !loaded && !ancestors.length ? <div className="elders-list is-loading" role="status" aria-label="جارٍ التحميل">{[0, 1, 2, 3, 4].map((item) => <span key={item} />)}</div>
          : !visibleAncestors.length ? <div className="elders-note"><p>{search ? `لا يوجد جد أو ابن باسم «${search.trim()}».` : `لم تُسجل بعد عائلة من ${ELDER_GENERATIONS} أجيال.`}</p>{search && <button type="button" onClick={() => setSearch('')}>امسح البحث</button>}</div>
          : <ul className="elders-list">
            {visibleAncestors.map((ancestor) => {
              const id = ancestor.root_person_id
              const open = openId === id
              const spouses = safePeople(ancestor.spouses)
              const children = safePeople(ancestor.branches)
              const shown = allChildrenOf === id ? children : children.slice(0, SHOWN)
              return <li key={id} id={`elder-${id}`} className={open ? 'is-open' : ''}>
                <button type="button" className="elder-row" aria-expanded={open} onClick={() => setOpenId(open ? '' : id)}>
                  {avatar({ full_name: ancestor.root_name, photo_url: ancestor.photo_url, gender: ancestor.root_gender }, 'elder-face')}
                  <span className="elder-words"><strong>{ancestor.root_name}</strong><small>{ancestor.descendant_count} من الذرية، {generations(ancestor.max_depth)}</small><Relief count={ancestor.max_depth} /></span>
                  <svg className="elder-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9.500 6 6 6-6" /></svg>
                </button>
                {open && <div className="elder-more">
                  {spouses.length > 0 && <><h2>{spouses.length > 1 ? 'زوجاته' : 'زوجته'}</h2><div className="elder-people">{spouses.map((person) => <button type="button" key={person.person_id} onClick={() => openPerson(person.person_id)}>{avatar(person, 'elder-small-face')}<span>{person.full_name}</span></button>)}</div></>}
                  {children.length > 0 && <><h2>أبناؤه وبناته <span>{children.length}</span></h2><div className="elder-people">{shown.map((person) => <button type="button" key={person.person_id} onClick={() => openPerson(person.person_id)}>{avatar(person, 'elder-small-face')}<span>{person.full_name}</span></button>)}</div>
                    {children.length > shown.length && <button type="button" className="elder-all" onClick={() => setAllChildrenOf(id)}>اعرض الكل ({children.length})</button>}</>}
                  <div className="elder-actions"><button type="button" className="is-main" onClick={() => openTree(id)}><HeritageIcon name="tree" />شجرته</button><button type="button" onClick={() => openPerson(id)}><HeritageIcon name="person" />ملفه</button></div>
                </div>}
              </li>
            })}
          </ul>}
      </div>
    </section>,
    mainTarget,
  ) : null

  return <>{desktopLauncher}{homeLauncher}{screen}</>
}
