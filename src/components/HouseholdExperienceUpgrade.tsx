import { useEffect, useMemo, useState } from 'react'
import { keep, known, knownPersonName, loadHousehold, rememberPeople } from '../lib/profileData'
import { openHomeHub } from '../lib/homeHub'
import { fetchHouseholdPage, knownHouseholds, type DirectoryHousehold } from '../lib/directoryData'
import { openShare } from '../share/ShareSheet'
import { HeritageIcon, Portrait } from './Heritage'
import HouseCard from './HouseCard'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { childrenCount, shortName } from '../lib/arabicText'
import { clearHouseholdShareParam, householdIdFromLocation, householdShareUrl } from '../lib/householdUrl'
import '../household-experience.css'

type Gender = 'male' | 'female' | null

type Person = {
  id: string
  full_name: string
  gender: Gender
  birth_year: number | null
  is_deceased: boolean
  description: string | null
}

type LineageContext = {
  lineage_name: string
  root_person_id: string
  root_name: string
  generation: number
  branch_person_id: string | null
  branch_name: string | null
}

type HouseholdRpcRow = {
  family_unit_id: string | null
  family_display_name: string | null
  spouse_person_id: string | null
  spouse_name: string | null
  spouse_gender: Gender
  child_person_id: string | null
  child_name: string | null
  child_gender: Gender
  child_direct_child_count: number
  child_has_children: boolean
  group_type: 'family_unit' | 'unassigned'
}

type Child = {
  id: string
  name: string
  gender: Gender
  childCount: number
}

type HouseholdGroup = {
  key: string
  familyUnitId: string | null
  spouseId: string | null
  spouseName: string | null
  spouseGender: Gender
  children: Child[]
  unassigned: boolean
}

type HouseholdOpenEvent = CustomEvent<{ householdId?: string }>

function numberValue(value: unknown): number {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

function displayLineage(value: string | null | undefined): string {
  if (!value) return 'النسب غير مكتمل بعد'
  return value.replace(/^عائلة\s+/, 'نسب ')
}

function groupRows(rows: HouseholdRpcRow[]): HouseholdGroup[] {
  const groups = new Map<string, HouseholdGroup>()
  for (const row of rows) {
    const key = row.family_unit_id || '__unassigned__'
    let group = groups.get(key)
    if (!group) {
      group = {
        key,
        familyUnitId: row.family_unit_id,
        spouseId: row.spouse_person_id,
        spouseName: row.spouse_name,
        spouseGender: row.spouse_gender,
        children: [],
        unassigned: row.group_type === 'unassigned',
      }
      groups.set(key, group)
    }
    if (row.child_person_id && row.child_name && !group.children.some((child) => child.id === row.child_person_id)) {
      group.children.push({
        id: row.child_person_id,
        name: row.child_name,
        gender: row.child_gender,
        childCount: numberValue(row.child_direct_child_count),
      })
    }
  }
  return [...groups.values()]
}

function openPerson(id: string): void {
  const url = new URL(window.location.href)
  url.searchParams.delete('household')
  url.hash = `#/person/${id}`
  window.location.href = url.toString()
}

function HouseholdHomePreview({ onOpen }: { onOpen: (id: string) => void }) {
  const [rows, setRows] = useState<DirectoryHousehold[]>(() => knownHouseholds('')?.rows.slice(0, 6) ?? [])
  const [loading, setLoading] = useState(() => !rows.length)

  useEffect(() => {
    let cancelled = false
    // Same page and cache as the families screen, so opening it afterwards is instant.
    void fetchHouseholdPage(0, '').then((page) => { if (!cancelled) setRows(page.rows.slice(0, 6)) })
      .catch((): void => undefined).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  return <section className="section-block household-home-block">
    <div className="section-title">
      <div><span className="eyebrow">دليل الأسر</span><h2>أسر البلد</h2></div>
      <button className="text-link" type="button" onClick={() => openHomeHub('families')}>عرض الكل</button>
    </div>
    {loading ? <div className="household-home-loading">جارٍ تحميل الأسر…</div> : rows.length ? <div className="house-street">
      {rows.map((item) => <HouseCard key={item.household_id} householdId={item.household_id} husbandId={item.husband_person_id} title={item.display_name} husbandName={item.husband_name} subtitle={childrenCount(item.child_count)} onOpen={() => onOpen(item.household_id)} />)}
    </div> : <div className="empty-state"><strong>لا توجد أسر مكتملة بعد</strong><span>تظهر الأسرة تلقائيًا بمجرد اعتماد الزواج.</span></div>}
  </section>
}

const ordinals = ['الأولى', 'الثانية', 'الثالثة', 'الرابعة']

function HouseholdHouse({ group, title, startsOpen, onOpenPerson }: { group: HouseholdGroup; title: string; startsOpen: boolean; onOpenPerson: (id: string) => void }) {
  const [open, setOpen] = useState(startsOpen)
  return <article className={`household-marriage-card household-house${open ? ' open' : ''}`}>
    <button className="household-house-roof" type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      <span><small>{title}</small><strong>{group.spouseName}</strong></span>
      <em>{childrenCount(group.children.length)}</em>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    {open && <div className="household-child-grid">
      {group.spouseId && <button type="button" className="female household-house-spouse" data-person-id={group.spouseId} onClick={() => onOpenPerson(group.spouseId as string)}>
        <Portrait className="house-person" gender={group.spouseGender} name={group.spouseName ?? ''} /><span><strong>{group.spouseName}</strong><small>{title} · فتح الملف</small></span><i>‹</i>
      </button>}
      {group.children.map((child) => <button type="button" key={child.id} data-person-id={child.id} className={child.gender === 'female' ? 'female' : ''} onClick={() => onOpenPerson(child.id)}>
        <Portrait className="house-person" gender={child.gender} name={child.name} /><span><strong>{child.name}</strong><small>{childrenCount(child.childCount)}</small></span><i>‹</i>
      </button>)}
      {!group.children.length && <p className="household-no-children">لا يوجد أبناء مسجلون لهذه الزيجة.</p>}
    </div>}
  </article>
}

function HouseholdProfile({ householdId, onClose }: { householdId: string; onClose: () => void }) {
  const [husband, setHusband] = useState<Person | null>(null)
  const [context, setContext] = useState<LineageContext | null>(null)
  const [groups, setGroups] = useState<HouseholdGroup[]>([])
  const [descendantCount, setDescendantCount] = useState(0)
  const [generationDepth, setGenerationDepth] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    document.body.classList.add('household-profile-open')
    return () => document.body.classList.remove('household-profile-open')
  }, [])

  useEffect(() => {
    if (!supabase) {
      setError('تعذر الاتصال بقاعدة البيانات.')
      setLoading(false)
      return
    }
    let cancelled = false
    type Answer = { person: Person; households: HouseholdRpcRow[]; context: LineageContext | null; descendants: number; generations: number }
    const key = `house:${householdId}`
    const show = (answer: Answer) => {
      setHusband(answer.person)
      setGroups(groupRows(answer.households))
      setContext(answer.context)
      setDescendantCount(answer.descendants)
      setGenerationDepth(answer.generations)
      setLoading(false)
      rememberPeople([
        { id: answer.person.id, name: answer.person.full_name, gender: answer.person.gender },
        ...answer.households.flatMap((row) => [
          { id: row.spouse_person_id, name: row.spouse_name, gender: row.spouse_gender },
          { id: row.child_person_id, name: row.child_name, gender: row.child_gender },
        ]),
      ])
    }
    async function load(): Promise<void> {
      const seen = known<Answer>(key)
      setError('')
      if (seen) show(seen)
      else setLoading(true)
      const { person, households, context: lineage, descendants } = await loadHousehold(householdId)
      if (cancelled) return
      if (person.error || !person.data || households.error) {
        if (seen) return
        setError('تعذر تحميل ملف الأسرة الآن.')
        setLoading(false)
        return
      }
      const generations = ((descendants.data ?? []) as Array<{ generation?: number }>).map((row) => numberValue(row.generation))
      const answer: Answer = {
        person: person.data as Person,
        households: (households.data ?? []) as HouseholdRpcRow[],
        context: ((lineage.data ?? []) as LineageContext[])[0] ?? null,
        descendants: generations.filter((value) => value > 0).length,
        generations: generations.length ? Math.max(...generations) : 0,
      }
      show(answer)
      keep(key, answer)
    }
    void load()
    return () => { cancelled = true }
  }, [householdId])

  const expected = knownPersonName(householdId)
  const spouseGroups = useMemo(() => groups.filter((group) => !group.unassigned && group.spouseId), [groups])
  const unassignedGroup = useMemo(() => groups.find((group) => group.unassigned) ?? null, [groups])
  const directChildrenCount = useMemo(() => new Set(groups.flatMap((group) => group.children.map((child) => child.id))).size, [groups])
  const householdName = husband ? `أسرة ${husband.full_name}` : 'ملف الأسرة'
  const lineageName = context ? displayLineage(context.lineage_name) : ''
  const branchName = context?.branch_name || ''
  const figures: Array<[string, number]> = [['الزوجات', spouseGroups.length], ['الأبناء', directChildrenCount]]
  if (descendantCount > directChildrenCount) figures.push(['الذرية', descendantCount])
  if (generationDepth > 1) figures.push(['الأجيال', generationDepth])

  return <div className="household-profile-layer" role="dialog" aria-modal="true" aria-label="ملف الأسرة">
    <div className="household-profile-page">
      <header className="household-profile-topbar">
        <button type="button" onClick={onClose} aria-label="إغلاق ملف الأسرة">×</button>
        <div><small>صلة القرابة</small><strong>ملف الأسرة</strong></div>
      </header>

      {loading ? <>
        {expected && <section className="household-profile-hero">
          <Portrait className="household-profile-avatar" gender={expected.gender ?? 'male'} name={expected.name} />
          <div className="household-profile-title"><h1>أسرة {expected.name}</h1></div>
        </section>}
        <div className="household-waiting" role="status" aria-label="جارٍ تحميل ملف الأسرة"><span /><span /><span /></div>
      </> : error || !husband ? <div className="household-profile-state error">{error || 'الأسرة غير موجودة.'}</div> : <>
        <section className="household-profile-hero" data-person-id={husband.id} data-person-name={husband.full_name}>
          <Portrait className="household-profile-avatar" gender={husband.gender ?? 'male'} name={husband.full_name} />
          <div className="household-profile-title">
            <h1>{householdName}</h1>
            {lineageName && <p>{[lineageName, branchName].filter(Boolean).join(' · ')}</p>}
          </div>
          <dl className="household-figures">
            {figures.map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}
          </dl>
        </section>

        <div className="household-share-actions">
          <button type="button" className="household-share-image household-open-husband" aria-label={`فتح ملف ${shortName(husband.full_name)}`} onClick={() => openPerson(husband.id)}><HeritageIcon name="person" /><b>الملف الشخصي</b></button>
          <button type="button" className="household-share-image" onClick={() => openShare({
            title: householdName,
            text: [householdName, [lineageName, branchName].filter(Boolean).join(' · ')].filter(Boolean).join('\n'),
            url: householdShareUrl(householdId),
            fileName: householdName,
            render: async () => (await import('../share/cards')).householdCard({
              id: householdId,
              husband: { id: husband.id, name: husband.full_name, gender: husband.gender ?? 'male' },
              lineage: [lineageName, branchName].filter(Boolean).join(' · '),
              wives: spouseGroups.length, children: directChildrenCount, descendants: descendantCount, generations: generationDepth,
              groups: groups.map((group) => ({
                wife: group.unassigned || !group.spouseName ? null : { id: group.spouseId ?? undefined, name: group.spouseName, gender: group.spouseGender ?? 'female' },
                children: group.children.map((child) => ({ id: child.id, name: child.name, gender: child.gender })),
              })),
            }),
          })}><HeritageIcon name="share" /><b>مشاركة الأسرة</b></button>
        </div>


        <section className="household-marriages-section">
          <h2>الزوجات والأبناء</h2>
          <div className="household-marriage-list">
            {spouseGroups.map((group, index) => <HouseholdHouse key={group.key} group={group} title={spouseGroups.length > 1 ? `الزوجة ${ordinals[index] ?? index + 1}` : 'الزوجة'} startsOpen={index === 0} onOpenPerson={openPerson} />)}
          </div>
        </section>

        {unassignedGroup && unassignedGroup.children.length > 0 && <section className="household-unassigned-section">
          <div><span>بيانات غير مكتملة</span><h2>الوالد/الوالدة الآخر غير محدد</h2><p>هؤلاء الأبناء مرتبطون برأس الأسرة، لكن البيانات الحالية لا تكفي لإسنادهم إلى زواج محدد. لن يقوم النظام بالتخمين.</p></div>
          <div className="household-child-grid">{unassignedGroup.children.map((child) => <button type="button" key={child.id} onClick={() => openPerson(child.id)}><Portrait className="house-person" gender={child.gender} name={child.name} /><span><strong>{child.name}</strong><small>بحاجة لاستكمال الوالدين</small></span><i>‹</i></button>)}</div>
        </section>}

        <section className="household-profile-note">يُحدّث ملف الأسرة تلقائيًا من الزواج وعلاقات الأب والأم والنسب المعتمدة.</section>
      </>}
    </div>
  </div>
}

export default function HouseholdExperienceUpgrade() {
  const [householdId, setHouseholdId] = useState('')
  const [homeHost, setHomeHost] = useState<HTMLElement | null>(null)
  const [householdCount, setHouseholdCount] = useState<number | null>(null)

  useEffect(() => {
    const directHouseholdId = householdIdFromLocation()
    if (directHouseholdId) setHouseholdId(directHouseholdId)
  }, [])

  useEffect(() => {
    if (!supabase) return
    void supabase.rpc('get_household_stats_v1').then(({ data }) => {
      const row = ((data ?? []) as Array<{ household_count?: number }>)[0]
      if (row) setHouseholdCount(numberValue(row.household_count))
    })
  }, [])

  useEffect(() => {
    const handler = (event: Event) => {
      const id = (event as HouseholdOpenEvent).detail?.householdId
      if (id) setHouseholdId(id)
    }
    window.addEventListener('sila:open-household', handler)
    return () => window.removeEventListener('sila:open-household', handler)
  }, [])

  useEffect(() => {
    let host: HTMLElement | null = null
    const apply = () => {
      const anchor = document.querySelector<HTMLElement>('.household-home-anchor')
      if (anchor && !document.querySelector('.household-home-portal-host')) {
        host = document.createElement('div')
        host.className = 'household-home-portal-host'
        anchor.replaceChildren(host)
        setHomeHost(host)
      }

      for (const button of document.querySelectorAll<HTMLButtonElement>('.segmented-control button')) {
        if (button.textContent?.trim() === 'عائلة') {
          button.style.display = 'none'
          if (button.classList.contains('active')) {
            const personButton = [...button.parentElement!.querySelectorAll<HTMLButtonElement>('button')].find((item) => item.textContent?.trim() === 'شخص')
            personButton?.click()
          }
        }
      }

      for (const button of document.querySelectorAll<HTMLButtonElement>('.desktop-nav button, .service-tile, .home-section-heading button')) {
        if (button.textContent?.trim() === 'شجرة العائلة') button.textContent = 'شجرة النسب'
      }
      for (const heading of document.querySelectorAll<HTMLElement>('.home-section-heading h2')) {
        if (heading.textContent?.trim() === 'شجرة العائلة') heading.textContent = 'شجرة النسب'
      }
      for (const strong of document.querySelectorAll<HTMLElement>('.service-tile strong')) {
        if (strong.textContent?.trim() === 'العائلات') {
          strong.textContent = 'الأسر'
          const tile = strong.closest<HTMLButtonElement>('.service-tile')
          const small = tile?.querySelector('small')
          const icon = tile?.querySelector<HTMLElement>('.service-icon')
          if (small) small.textContent = 'الأسر المنشأة تلقائيًا'
          if (icon && householdCount != null) icon.textContent = String(householdCount)
        }
      }
      for (const input of document.querySelectorAll<HTMLInputElement>('input[placeholder*="عائلة"]')) {
        input.placeholder = input.placeholder.replace('عائلة', 'أسرة')
        input.setAttribute('aria-label', (input.getAttribute('aria-label') || '').replace('عائلة', 'أسرة'))
      }
    }

    apply()
    const observer = new MutationObserver(apply)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      if (host) host.remove()
    }
  }, [householdCount])

  function closeHousehold(): void {
    setHouseholdId('')
    clearHouseholdShareParam()
    document.body.classList.remove('household-profile-open')
  }

  return <>
    {homeHost && createPortal(<HouseholdHomePreview onOpen={setHouseholdId} />, homeHost)}
    {householdId && <HouseholdProfile householdId={householdId} onClose={closeHousehold} />}
  </>
}
