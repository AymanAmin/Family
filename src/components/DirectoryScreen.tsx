import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { fetchHouseholdPage, fetchPeoplePage, knownHouseholds, knownPeople, type AreaCount, type DirectoryFilters, type DirectoryHousehold, type DirectoryPerson, type PeoplePage } from '../lib/directoryData'
export type { DirectoryPerson } from '../lib/directoryData'
import { HeritageIcon, Portrait } from './Heritage'
import HouseCard from './HouseCard'
import DirectoryFilterBar, { filterWords } from './DirectoryFilterBar'
import { supabase } from '../lib/supabase'
import { childrenCount, wivesCount } from '../lib/arabicText'
import VerifiedBadge from './VerifiedBadge'


type Props = {
  initialTerm?: string
  initialTab?: 'all' | 'people' | 'families'
  isAdmin?: boolean
  onOpenPerson: (person: DirectoryPerson) => void
}

type Tab = 'all' | 'people' | 'families'
function PersonCard({ item, withArea, onOpen }: { item: DirectoryPerson; withArea: boolean; onOpen: (item: DirectoryPerson) => void }) {
  const meta = item.is_deceased ? (item.gender === 'female' ? 'رحمها الله' : 'رحمه الله') : item.birth_year ? `مواليد ${item.birth_year}` : withArea ? item.area_name ?? '' : ''
  return (
    <button className="directory-person-card" type="button" data-person-id={item.id} onClick={() => onOpen(item)}>
      <Portrait className="directory-avatar" gender={item.gender} name={item.full_name} />
      <span className="directory-card-copy">
        <span className="verified-name-line"><strong>{item.full_name}</strong>{item.is_verified && <VerifiedBadge compact />}</span>
        {meta && <small>{meta}</small>}
      </span>
      <span className="directory-arrow" aria-hidden="true">‹</span>
    </button>
  )
}

function HouseholdCard({ item, onOpen }: { item: DirectoryHousehold; onOpen: (item: DirectoryHousehold) => void }) {
  const counts = [item.spouse_count > 1 ? wivesCount(item.spouse_count) : '', childrenCount(item.child_count)].filter(Boolean).join(' · ')
  return <HouseCard householdId={item.household_id} husbandId={item.husband_person_id} title={item.display_name} husbandName={item.husband_name} subtitle={counts} onOpen={() => onOpen(item)} />
}


const HOUSEHOLD_STEP = 12

/** People-only and families-only addresses open on their own list, without loading the other one. */
function dedicatedTab(): Tab | null {
  const screen = new URL(window.location.href).searchParams.get('screen')
  return screen === 'directory-people' ? 'people' : screen === 'directory-families' ? 'families' : null
}

export default function DirectoryScreen({ initialTerm = '', initialTab = 'all', isAdmin = false, onOpenPerson }: Props) {
  const [term, setTerm] = useState(initialTerm)
  const [submittedTerm, setSubmittedTerm] = useState(initialTerm.trim())
  const [tab, setTab] = useState<Tab>(() => dedicatedTab() ?? initialTab)
  const [filters, setFilters] = useState<DirectoryFilters>({})
  const [areas, setAreas] = useState<{ list: AreaCount[]; none: number }>({ list: [], none: 0 })
  const [people, setPeople] = useState<DirectoryPerson[]>([])
  const [households, setHouseholds] = useState<DirectoryHousehold[]>([])
  const [peoplePage, setPeoplePage] = useState(0)
  const [householdPage, setHouseholdPage] = useState(0)
  const [peopleHasMore, setPeopleHasMore] = useState(false)
  const [householdHasMore, setHouseholdHasMore] = useState(false)
  const [shownHouseholds, setShownHouseholds] = useState(HOUSEHOLD_STEP)
  const [peopleCount, setPeopleCount] = useState<number | null>(null)
  const [householdCount, setHouseholdCount] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState<'people' | 'families' | null>(null)
  const [error, setError] = useState('')
  const [householdsLoading, setHouseholdsLoading] = useState(false)
  const requestRef = useRef(0)
  const householdRequestRef = useRef(0)
  const peoplePageRef = useRef(0)
  const householdPageRef = useRef(0)
  peoplePageRef.current = peoplePage
  householdPageRef.current = householdPage
  const debounceRef = useRef<number | null>(null)

  const loadPeople = useCallback(async (queryTerm: string, chosen: DirectoryFilters, fresh = false) => {
    if (!supabase) return
    const requestId = ++requestRef.current
    const known = knownPeople(queryTerm, chosen)
    const show = (page: PeoplePage | null) => {
      if (page) setAreas({ list: page.areas, none: page.noArea })
      setPeople(page?.rows ?? []); setPeopleCount(page?.count ?? null); setPeopleHasMore(page?.hasMore ?? false); setPeoplePage(0)
    }
    show(known)
    setLoading(!known)
    setError('')
    try {
      const result = await fetchPeoplePage(0, queryTerm, chosen, fresh)
      // Keep the list as it is when the reader has already asked for more of it.
      if (requestId === requestRef.current && peoplePageRef.current === 0) show(result)
    } catch (err) {
      if (requestId === requestRef.current && !known) setError(err instanceof Error ? err.message : 'تعذر تحميل الدليل.')
    } finally {
      if (requestId === requestRef.current) setLoading(false)
    }
  }, [])

  const loadHouseholds = useCallback(async (queryTerm: string, fresh = false) => {
    if (!supabase) return
    const requestId = ++householdRequestRef.current
    const known = knownHouseholds(queryTerm)
    const show = (page: { rows: DirectoryHousehold[]; count: number | null; hasMore: boolean }) => {
      setHouseholds(page.rows); setHouseholdCount(page.count); setHouseholdHasMore(page.hasMore); setHouseholdPage(0)
    }
    show(known ?? { rows: [], count: null, hasMore: false })
    setHouseholdsLoading(!known)
    try {
      const result = await fetchHouseholdPage(0, queryTerm, fresh)
      if (requestId === householdRequestRef.current && householdPageRef.current === 0) show(result)
    } catch (err) {
      if (requestId === householdRequestRef.current && !known) setError(err instanceof Error ? err.message : 'تعذر تحميل الأسر.')
    } finally {
      if (requestId === householdRequestRef.current) setHouseholdsLoading(false)
    }
  }, [])

  useEffect(() => {
    const value = initialTerm.trim()
    setTerm(initialTerm)
    setSubmittedTerm(value)
    setFilters({})
  }, [initialTerm])

  // Each list loads by itself, and only when it is on screen: families must not hold people back.
  const showPeople = tab === 'all' || tab === 'people'
  const showHouseholds = tab === 'all' || tab === 'families'
  useEffect(() => { if (showPeople) void loadPeople(submittedTerm, filters, true) }, [showPeople, submittedTerm, filters, loadPeople])
  useEffect(() => { if (showHouseholds) void loadHouseholds(submittedTerm) }, [showHouseholds, submittedTerm, loadHouseholds])

  // Have the next part ready before it is asked for.
  useEffect(() => {
    if (!showPeople || !peopleHasMore) return
    void fetchPeoplePage(peoplePage + 1, submittedTerm, filters).catch((): void => undefined)
  }, [showPeople, peopleHasMore, peoplePage, submittedTerm, filters])
  useEffect(() => setShownHouseholds(HOUSEHOLD_STEP), [submittedTerm])
  useEffect(() => {
    if (!showHouseholds || !householdHasMore || shownHouseholds + HOUSEHOLD_STEP < households.length) return
    void fetchHouseholdPage(householdPage + 1, submittedTerm).catch((): void => undefined)
  }, [showHouseholds, householdHasMore, shownHouseholds, households.length, householdPage, submittedTerm])

  function moreHouseholds() {
    setShownHouseholds((count) => count + HOUSEHOLD_STEP)
    if (householdHasMore && shownHouseholds + HOUSEHOLD_STEP >= households.length) void loadMore('families')
  }

  // On a page of its own, a list continues by itself as the reader nears its end.
  const moreRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    const button = moreRef.current
    if (tab === 'all' || !button || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver((entries) => { if (entries[0]?.isIntersecting) button.click() }, { rootMargin: '700px 0px' })
    observer.observe(button)
    return () => observer.disconnect()
  }, [tab, people.length, households.length, shownHouseholds, peopleHasMore, householdHasMore])

  useEffect(() => setTab(dedicatedTab() ?? initialTab), [initialTab])
  useEffect(() => () => { if (debounceRef.current) window.clearTimeout(debounceRef.current) }, [])

  function updateTerm(value: string) {
    setTerm(value)
    if (debounceRef.current) window.clearTimeout(debounceRef.current)
    const normalized = value.trim()
    if (normalized.length === 1) return
    debounceRef.current = window.setTimeout(() => {
      setSubmittedTerm(normalized)
    }, tab === 'people' ? 90 : 450)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (debounceRef.current) window.clearTimeout(debounceRef.current)
    const value = term.trim()
    if (value.length === 1) return
    setSubmittedTerm(value)
  }

  function clearSearch() {
    if (debounceRef.current) window.clearTimeout(debounceRef.current)
    setTerm('')
    setSubmittedTerm('')
  }

  function openHousehold(item: DirectoryHousehold) {
    window.dispatchEvent(new CustomEvent('sila:open-household', { detail: { householdId: item.household_id } }))
  }

  async function loadMore(kind: 'people' | 'families') {
    if (loadingMore) return
    setLoadingMore(kind)
    setError('')
    const request = kind === 'people' ? requestRef.current : householdRequestRef.current
    const outdated = () => request !== (kind === 'people' ? requestRef.current : householdRequestRef.current)
    try {
      if (kind === 'people') {
        const nextPage = peoplePage + 1
        const result = await fetchPeoplePage(nextPage, submittedTerm, filters)
        if (outdated()) return
        setPeople((current) => [...current, ...result.rows.filter((row) => !current.some((old) => old.id === row.id))])
        setPeopleCount(result.count)
        setPeopleHasMore(result.hasMore)
        setPeoplePage(nextPage)
      } else {
        const nextPage = householdPage + 1
        const result = await fetchHouseholdPage(nextPage, submittedTerm)
        if (outdated()) return
        setHouseholds((current) => [...current, ...result.rows.filter((row) => !current.some((old) => old.household_id === row.household_id))])
        setHouseholdCount(result.count)
        setHouseholdHasMore(result.hasMore)
        setHouseholdPage(nextPage)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل المزيد.')
    } finally {
      setLoadingMore(null)
    }
  }

  const waitingForSecondCharacter = term.trim().length === 1
  const words = filterWords(filters)
  const peopleHeading = filters.area ? `أهل ${filters.area}` : submittedTerm ? `نتائج «${submittedTerm}»` : words.length ? 'نتيجة التصفية' : filters.sort ? 'كل الأهالي' : 'أُضيفوا حديثًا'
  const under = [filters.area && submittedTerm ? `«${submittedTerm}»` : '', ...words].filter(Boolean).join('، ')

  return (
    <section className="directory-v2-page">
      <div className="directory-v2-hero">
        <div className="directory-v2-heading">
          <span className="directory-kicker">دليل صلة</span>
          <h1>اعثر على الشخص أو الأسرة بسرعة</h1>
          <p>اكتب الاسم أو جزءًا منه، ثم اختر من النتائج.</p>
        </div>
        <form className="directory-search-box" onSubmit={submit} role="search">
          <span className="directory-search-icon"><HeritageIcon name="search" /></span>
          <input value={term} onChange={(event) => updateTerm(event.target.value)} placeholder="ابحث باسم شخص أو أسرة…" autoComplete="off" enterKeyHint="search" aria-label="البحث في دليل الأشخاص والأسر" />
          {term && <button className="directory-clear" type="button" onClick={clearSearch} aria-label="مسح البحث">×</button>}
          <button className="directory-search-submit" type="submit" disabled={waitingForSecondCharacter}>بحث</button>
        </form>
        {waitingForSecondCharacter && <div className="directory-search-tip">اكتب حرفًا ثانيًا لبدء البحث السريع.</div>}
        {tab !== 'families' && <DirectoryFilterBar term={submittedTerm} filters={filters} areas={areas.list} noArea={isAdmin ? areas.none : 0} onChange={setFilters} />}
        <div className="directory-tabs" role="tablist" aria-label="نوع النتائج">
          <button className={tab === 'all' ? 'active' : ''} type="button" onClick={() => setTab('all')}>الكل</button>
          <button className={tab === 'people' ? 'active' : ''} type="button" onClick={() => setTab('people')}>الأشخاص {peopleCount != null && <b>{peopleCount}</b>}</button>
          <button className={tab === 'families' ? 'active' : ''} type="button" onClick={() => setTab('families')}>الأسر {householdCount != null && <b>{householdCount}</b>}</button>
        </div>
      </div>

      {error && <div className="directory-inline-error" role="alert">{error}</div>}
      <div className="directory-result-stack" aria-live="polite">
          {showPeople && (
            <section className="directory-result-section">
              <header><div><span>الأفراد</span><h2>{peopleHeading}</h2>{under && <p>{under}</p>}</div>{peopleCount != null && <strong>{peopleCount}</strong>}</header>
              {loading && !people.length ? <div className="directory-person-list arch-skeleton" aria-label="جارٍ التحميل">{Array.from({ length: 9 }, (_, index) => <span key={index} />)}</div> : people.length ? <div className="directory-person-list">{people.map((item) => <PersonCard key={item.id} item={item} withArea={!filters.area} onOpen={onOpenPerson} />)}</div> : <div className="directory-empty">لا يوجد أحد بهذه الشروط.{Object.values(filters).some(Boolean) && <button type="button" onClick={() => setFilters({})}>امسح التصفية</button>}</div>}
              {peopleHasMore && <button ref={tab === 'people' ? moreRef : undefined} className="directory-more" type="button" disabled={loadingMore === 'people'} onClick={() => void loadMore('people')}>{loadingMore === 'people' ? 'جارٍ التحميل…' : 'عرض المزيد من الأشخاص'}</button>}
            </section>
          )}

          {showHouseholds && (
            <section className="directory-result-section family-results household-results">
              <header><div><span>الأسر</span><h2>{submittedTerm ? 'الأسر المطابقة' : 'أسر البلد'}</h2></div>{householdCount != null && <strong>{householdCount}</strong>}</header>
              {householdsLoading && !households.length ? <div className="house-village arch-skeleton houses" aria-label="جارٍ التحميل">{Array.from({ length: 6 }, (_, index) => <span key={index} />)}</div> : households.length ? <div className="house-village">{households.slice(0, shownHouseholds).map((item) => <HouseholdCard key={item.household_id} item={item} onOpen={openHousehold} />)}</div> : <div className="directory-empty">لا توجد أسر مطابقة.</div>}
              {(householdHasMore || shownHouseholds < households.length) && <button ref={tab === 'families' ? moreRef : undefined} className="directory-more" type="button" disabled={loadingMore === 'families' && shownHouseholds >= households.length} onClick={moreHouseholds}>{loadingMore === 'families' && shownHouseholds >= households.length ? 'جارٍ تحميل المزيد…' : 'عرض المزيد من الأسر'}</button>}
            </section>
          )}
      </div>
    </section>
  )
}
