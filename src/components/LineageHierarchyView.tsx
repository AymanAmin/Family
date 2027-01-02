import { useEffect, useRef, useState } from 'react'
import { keep, known } from '../lib/profileData'
import { arabicCount, childrenCount, shortName, splitName, wivesCount } from '../lib/arabicText'
import { setLineageShare } from '../lib/lineageShare'
import { Portrait } from './Heritage'
import { supabase } from '../lib/supabase'

type Gender = 'male' | 'female' | null

type LineageContext = {
  lineage_id: string
  lineage_name: string
  root_person_id: string
  root_name: string
  generation: number
  branch_person_id: string | null
  branch_name: string | null
  ancestry_path: Array<{ person_id: string; full_name: string; generation: number }> | null
}

type LineageOverview = {
  root_person_id: string
  descendant_count: number
  direct_children_count: number
  max_depth: number
}

type SpouseSummary = {
  family_unit_id: string
  person_id: string
  full_name: string
  gender: Gender
  display_name: string | null
  child_count: number
}

type ChildRow = {
  person_id: string
  full_name: string
  gender: Gender
  direct_child_count: number
  has_children: boolean
  spouses: SpouseSummary[]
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
  child_spouses: unknown
  group_type: 'family_unit' | 'unassigned'
}

type HouseholdGroup = {
  key: string
  family_unit_id: string | null
  family_display_name: string | null
  spouse: SpouseSummary | null
  children: ChildRow[]
  group_type: 'family_unit' | 'unassigned'
}

type Props = {
  personId: string
  personName: string
  personGender?: string | null
  onOpenPerson: (personId: string) => void
  onShowNetwork: () => void
}

type Step = { id: string; name: string; gender: string | null }

type LineageAnswer = { context: LineageContext; overview: LineageOverview | null; households: Record<string, HouseholdGroup[]> }

function normalizeSpouses(value: unknown): SpouseSummary[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item): SpouseSummary[] => {
    if (!item || typeof item !== 'object') return []
    const row = item as Record<string, unknown>
    if (typeof row.person_id !== 'string' || typeof row.full_name !== 'string' || typeof row.family_unit_id !== 'string') return []
    return [{
      family_unit_id: row.family_unit_id,
      person_id: row.person_id,
      full_name: row.full_name,
      gender: row.gender === 'male' || row.gender === 'female' ? row.gender : null,
      display_name: typeof row.display_name === 'string' ? row.display_name : null,
      child_count: typeof row.child_count === 'number' ? row.child_count : Number(row.child_count ?? 0) || 0,
    }]
  })
}

function groupHouseholdRows(rows: HouseholdRpcRow[]): HouseholdGroup[] {
  const groups = new Map<string, HouseholdGroup>()

  for (const row of rows) {
    const key = row.family_unit_id || '__unassigned__'
    let group = groups.get(key)
    if (!group) {
      group = {
        key,
        family_unit_id: row.family_unit_id,
        family_display_name: row.family_display_name,
        spouse: row.spouse_person_id && row.spouse_name ? {
          family_unit_id: row.family_unit_id || '',
          person_id: row.spouse_person_id,
          full_name: row.spouse_name,
          gender: row.spouse_gender,
          display_name: row.family_display_name,
          child_count: 0,
        } : null,
        children: [],
        group_type: row.group_type,
      }
      groups.set(key, group)
    }

    if (row.child_person_id && row.child_name && !group.children.some((child) => child.person_id === row.child_person_id)) {
      group.children.push({
        person_id: row.child_person_id,
        full_name: row.child_name,
        gender: row.child_gender,
        direct_child_count: Number(row.child_direct_child_count ?? 0) || 0,
        has_children: Boolean(row.child_has_children),
        spouses: normalizeSpouses(row.child_spouses),
      })
    }
  }

  return [...groups.values()].map((group) => ({
    ...group,
    spouse: group.spouse ? { ...group.spouse, child_count: group.children.length } : null,
  }))
}

const branchesCount = (count: number) => arabicCount(count, { one: 'فرع', two: 'فرع', few: 'فروع', many: 'فرعًا' })
/** The counted word alone, because the number stands above it in its own size. */
const wordOf = (text: string) => text.replace(/^\d+\s*/u, '')

async function fetchHouseholds(id: string): Promise<HouseholdGroup[]> {
  const { data, error } = await supabase!.rpc('get_lineage_households_v2', { p_person_id: id })
  if (error) throw error
  return groupHouseholdRows((data ?? []) as HouseholdRpcRow[])
}

/** From the top ancestor down to the father, whose children (the person among them) are then on screen. */
function startingTrail(context: LineageContext): Step[] {
  const path = (Array.isArray(context.ancestry_path) ? context.ancestry_path : []).map((item): Step => ({ id: item.person_id, name: item.full_name, gender: null }))
  const root: Step = { id: context.root_person_id, name: context.root_name, gender: 'male' }
  if (path[0]?.id !== root.id) return [root]
  path[0] = root
  return path.length > 1 ? path.slice(0, -1) : path
}

function spouseWords(spouses: SpouseSummary[]) {
  if (!spouses.length) return ''
  if (spouses.length > 1) return spouses[0].gender === 'male' ? '' : wivesCount(spouses.length)
  return `${spouses[0].gender === 'male' ? 'زوجها' : 'زوجته'} ${shortName(spouses[0].full_name)}`
}

/** One generation at a time: the road down from the top ancestor, then the children of whoever it stops at. */
export default function LineageHierarchyView({ personId, personName, personGender, onOpenPerson, onShowNetwork }: Props) {
  const [answer, setAnswer] = useState<LineageAnswer | null>(null)
  const [households, setHouseholds] = useState<Record<string, HouseholdGroup[]>>({})
  const [trail, setTrail] = useState<Step[]>([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [failedId, setFailedId] = useState('')
  const placeRef = useRef<HTMLDivElement>(null)
  const movedRef = useRef(false)

  useEffect(() => {
    if (!supabase || !personId) { setLoading(false); return }
    let cancelled = false

    async function load() {
      const saved = known<LineageAnswer>(`lineage-steps:${personId}`)
      movedRef.current = false
      setMessage('')
      setFailedId('')
      setAnswer(saved)
      setHouseholds(saved?.households ?? {})
      setTrail(saved ? startingTrail(saved.context) : [])
      setLoading(!saved)

      const { data, error } = await supabase!.rpc('get_person_lineage_context', { p_person_id: personId })
      if (cancelled || (error && saved)) return
      const context = ((data ?? []) as LineageContext[])[0] ?? null
      if (error || !context) {
        setAnswer(null)
        setLoading(false)
        setMessage(error ? 'تعذر تحميل الفروع الآن. تأكد من الاتصال وحاول مرة أخرى.' : 'أضف والد هذا الشخص وجده، وستظهر الفروع هنا عندما يتصل بجد أعلى معتمد.')
        return
      }

      const steps = startingTrail(context)
      try {
        const [overview, ...groups] = await Promise.all([
          supabase!.rpc('get_lineage_overview', { p_root_person_id: context.root_person_id, p_max_depth: 20 }),
          ...steps.map((step) => fetchHouseholds(step.id)),
        ])
        if (cancelled) return
        const next: LineageAnswer = {
          context,
          overview: ((overview.data ?? []) as LineageOverview[])[0] ?? null,
          households: Object.fromEntries(steps.map((step, index) => [step.id, groups[index]])),
        }
        keep(`lineage-steps:${personId}`, next)
        setAnswer(next)
        setHouseholds((current) => ({ ...current, ...next.households }))
        // A reader who already moved to another branch stays there.
        if (!movedRef.current) setTrail(steps)
        setLoading(false)
      } catch {
        if (cancelled || saved) return
        setLoading(false)
        setMessage('تعذر تحميل الفروع الآن. تأكد من الاتصال وحاول مرة أخرى.')
      }
    }

    void load()
    return () => { cancelled = true }
  }, [personId])

  const place = trail[trail.length - 1]
  const groups = place ? households[place.id] : undefined

  useEffect(() => {
    if (!place || groups || failedId === place.id) return
    let cancelled = false
    fetchHouseholds(place.id)
      .then((rows) => { if (!cancelled) setHouseholds((current) => ({ ...current, [place.id]: rows })) })
      .catch(() => { if (!cancelled) setFailedId(place.id) })
    return () => { cancelled = true }
  }, [place, groups, failedId])

  useEffect(() => {
    if (!movedRef.current || !place) return
    const box = placeRef.current
    if (box && box.getBoundingClientRect().top < 64) box.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [place])

  // The shared picture holds the generations that the reader opened.
  useEffect(() => {
    if (!answer || !trail.length) { setLineageShare(null); return }
    const childrenOf = (id: string) => (households[id] ?? []).flatMap((group) => group.children).map((child) => ({ id: child.person_id, gender: child.gender, name: child.full_name }))
    const { context, overview } = answer
    const branches = childrenOf(context.root_person_id)
    const genders = new Map(Object.keys(households).flatMap(childrenOf).map((child) => [child.id, child.gender]))
    setLineageShare({
      root: { id: context.root_person_id, gender: 'male', name: context.root_name },
      lineage: context.lineage_name,
      spouses: (households[context.root_person_id] ?? []).flatMap((group) => group.spouse ? [group.spouse.full_name] : []),
      stats: overview ? [
        { value: String(overview.direct_children_count), label: wordOf(branchesCount(overview.direct_children_count)) },
        { value: String(overview.descendant_count), label: 'من الذرية' },
        { value: String(overview.max_depth), label: 'أجيال' },
      ] : [],
      path: (Array.isArray(context.ancestry_path) ? context.ancestry_path : []).map((item) => ({ id: item.person_id, gender: genders.get(item.person_id) ?? null, name: item.full_name })),
      branches,
      generations: trail.length > 1
        ? [branches.filter((branch) => branch.id === trail[1].id), ...trail.slice(1).map((step) => childrenOf(step.id))].filter((rows) => rows.length)
        : [],
    })
    return () => setLineageShare(null)
  }, [answer, trail, households])

  function go(next: Step[]) {
    movedRef.current = true
    setFailedId('')
    setTrail(next)
  }

  function openChild(child: ChildRow) {
    const known = trail.some((step) => step.id === child.person_id)
    if (!child.has_children || known) onOpenPerson(child.person_id)
    else go([...trail, { id: child.person_id, name: child.full_name, gender: child.gender }])
  }

  if (loading) return <div className="lin-wait" role="status">جارٍ ترتيب الفروع…</div>

  if (!answer || !place) {
    return <div className="lin-wait">
      <strong>لم تظهر الفروع بعد</strong>
      <p>{message}</p>
      <button type="button" onClick={onShowNetwork}>ارجع إلى الشجرة</button>
    </div>
  }

  const { context, overview } = answer
  const home = startingTrail(context)
  const atHome = home[home.length - 1].id === place.id
  const atRoot = trail.length === 1
  const father = trail[trail.length - 2]
  const asChild = father && (households[father.id] ?? []).flatMap((group) => group.children).find((child) => child.person_id === place.id)
  const placeGender = place.gender ?? asChild?.gender ?? (place.id === personId ? personGender : null) ?? null
  const childTotal = (groups ?? []).reduce((sum, group) => sum + group.children.length, 0)
  const alone = groups?.length === 1 ? groups[0] : null

  return <section className="lin" aria-label={`فروع نسب ${personName}`}>
    <header className="lin-root">
      <button type="button" data-person-id={context.root_person_id} aria-label={`الجد الأعلى ${context.root_name}، اعرض فروعه`} aria-current={atRoot ? 'true' : undefined} onClick={() => go(trail.slice(0, 1))}>
        <Portrait className="lin-face" gender="male" name={context.root_name} />
        <span><small>الجد الأعلى</small><strong>{context.root_name}</strong></span>
      </button>
      {overview && <dl>
        <div><dd>{overview.direct_children_count}</dd><dt>{wordOf(branchesCount(overview.direct_children_count))}</dt></div>
        <div><dd>{overview.descendant_count}</dd><dt>من الذرية</dt></div>
        <div><dd>{overview.max_depth}</dd><dt>أجيال</dt></div>
      </dl>}
    </header>

    {(trail.length > 1 || !atHome) && <nav className="lin-trail" aria-label="الطريق من الجد الأعلى">
      {trail.map((step, index) => <span key={step.id}>
        {index > 0 && <i aria-hidden="true">‹</i>}
        <button type="button" title={step.name} aria-label={step.name} aria-current={index === trail.length - 1 ? 'true' : undefined} disabled={index === trail.length - 1} onClick={() => go(trail.slice(0, index + 1))}>{splitName(step.name)[0]}</button>
      </span>)}
      {!atHome && <button type="button" className="lin-home" onClick={() => go(home)}>ارجع إلى {splitName(personName)[0]}</button>}
    </nav>}

    <div className="lin-place" key={place.id} ref={placeRef}>
      <div className="lin-who">
        {!atRoot && <Portrait className="lin-face" gender={placeGender} name={place.name} />}
        <div>
          <h3>{atRoot ? 'الفروع' : place.name}</h3>
          <small>{[groups ? childrenCount(childTotal) : '', alone?.spouse ? spouseWords([alone.spouse]) : spouseWords((groups ?? []).flatMap((group) => group.spouse ? [group.spouse] : []))].filter(Boolean).join(' · ')}</small>
        </div>
        <button type="button" aria-label={`ملف ${place.name}`} onClick={() => onOpenPerson(place.id)}>الملف</button>
      </div>

      {failedId === place.id ? <div className="lin-wait" role="alert"><p>تعذر تحميل الأبناء.</p><button type="button" onClick={() => setFailedId('')}>حاول مرة أخرى</button></div>
        : !groups ? <div className="lin-wait" role="status">جارٍ تحميل الأبناء…</div>
          : !childTotal ? <div className="lin-wait"><p>لم يُسجّل له أبناء بعد.</p></div>
            : groups.map((group) => <section className="lin-house" key={group.key}>
              {groups.length > 1 && <header>
                {group.spouse
                  ? <button type="button" onClick={() => onOpenPerson(group.spouse!.person_id)}><small>{group.spouse.gender === 'male' ? 'من زوجها' : 'من زوجته'}</small> {group.spouse.full_name}</button>
                  : <span>{placeGender === 'female' ? 'الأب غير مسجل' : 'الأم غير مسجلة'}</span>}
                <b>{group.children.length}</b>
              </header>}
              {group.children.length > 0 && <div className="lin-doors">
                {group.children.map((child) => {
                  const [own, rest] = splitName(child.full_name)
                  return <button type="button" key={child.person_id} data-person-id={child.person_id} className={`${child.gender === 'female' ? 'female' : ''}${child.has_children ? ' has-children' : ''}${child.person_id === personId ? ' current' : ''}`} title={child.full_name} aria-label={`${child.full_name}، ${child.has_children ? `${childrenCount(child.direct_child_count)}، اعرضهم` : 'افتح الملف'}`} onClick={() => openChild(child)}>
                    <Portrait className="lin-face" gender={child.gender} name={child.full_name} />
                    <strong>{own}</strong>
                    <small>{child.has_children ? childrenCount(child.direct_child_count) : splitName(place.name)[0] === splitName(rest)[0] ? '' : rest}</small>
                  </button>
                })}
              </div>}
            </section>)}
      {childTotal > 0 && <p className="lin-tip">اضغط على من له أبناء لترى الجيل الذي بعده.</p>}
    </div>
  </section>
}
