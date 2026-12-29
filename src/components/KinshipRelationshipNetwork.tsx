import { useEffect, useMemo, useRef, useState } from 'react'
import { keep, known, loadKinship, rememberPeople } from '../lib/profileData'
import { Portrait } from './Heritage'
import { supabase } from '../lib/supabase'
import { shortName } from '../lib/arabicText'

type KinshipRow = {
  related_person_id: string
  full_name: string
  gender: string | null
  relation_type: string
  relation_detail: string | null
  is_inferred: boolean
  shared_parent_count: number | null
}

type DirectRelatedPerson = { id?: string; full_name?: string; gender?: string | null } | { id?: string; full_name?: string; gender?: string | null }[] | null

type Props = {
  personId: string
  personName: string
  personGender?: string | null
  onOpenPerson: (personId: string) => void
  onAddRelation?: () => void
}

const groupTitles: Record<string, string> = {
  parent: 'الوالدان', sibling: 'الإخوة والأخوات', spouse: 'الزوج / الزوجة', child: 'الأبناء والبنات',
  grandparent: 'الأجداد والجدات', grandchild: 'الأحفاد', paternal_uncle: 'الأعمام', paternal_aunt: 'العمات',
  maternal_uncle: 'الأخوال', maternal_aunt: 'الخالات', paternal_parent_sibling: 'أشقاء الأب', maternal_parent_sibling: 'أشقاء الأم',
  parent_sibling: 'أشقاء الوالدين', paternal_uncle_child: 'أبناء العم', paternal_aunt_child: 'أبناء العمة',
  maternal_uncle_child: 'أبناء الخال', maternal_aunt_child: 'أبناء الخالة', cousin: 'أبناء العمومة والخؤولة',
  nephew: 'أبناء الإخوة', niece: 'بنات الإخوة', great_grandparent: 'الأجداد الأعلى', great_grandchild: 'أحفاد الأحفاد',
  guardian: 'الولاية والوصاية', other: 'علاقات أخرى',
}

function relationLabel(type: string, gender: string | null): string {
  const female = gender === 'female'
  if (type === 'parent') return female ? 'الأم' : 'الأب'
  if (type === 'child') return female ? 'ابنة' : 'ابن'
  if (type === 'sibling') return female ? 'أخت' : 'أخ'
  if (type === 'spouse') return female ? 'زوجة' : 'زوج'
  if (type === 'grandparent') return female ? 'جدة' : 'جد'
  if (type === 'grandchild') return female ? 'حفيدة' : 'حفيد'
  if (type === 'paternal_uncle') return 'عم'
  if (type === 'paternal_aunt') return 'عمة'
  if (type === 'maternal_uncle') return 'خال'
  if (type === 'maternal_aunt') return 'خالة'
  if (type === 'paternal_parent_sibling') return female ? 'عمة' : 'عم'
  if (type === 'maternal_parent_sibling') return female ? 'خالة' : 'خال'
  if (type === 'parent_sibling') return female ? 'عمة / خالة' : 'عم / خال'
  if (type === 'paternal_uncle_child') return female ? 'بنت العم' : 'ابن العم'
  if (type === 'paternal_aunt_child') return female ? 'بنت العمة' : 'ابن العمة'
  if (type === 'maternal_uncle_child') return female ? 'بنت الخال' : 'ابن الخال'
  if (type === 'maternal_aunt_child') return female ? 'بنت الخالة' : 'ابن الخالة'
  if (type === 'cousin') return female ? 'قريبة من أبناء العمومة' : 'قريب من أبناء العمومة'
  if (type === 'nephew') return 'ابن الأخ / الأخت'
  if (type === 'niece') return 'بنت الأخ / الأخت'
  if (type === 'great_grandparent') return female ? 'جدة كبرى' : 'جد أكبر'
  if (type === 'great_grandchild') return female ? 'حفيدة من الجيل الأدنى' : 'حفيد من الجيل الأدنى'
  if (type === 'guardian') return 'ولي / وصي'
  return 'صلة قرابة'
}

function relatedPerson(value: DirectRelatedPerson) {
  if (!value) return null
  return Array.isArray(value) ? value[0] ?? null : value
}

function dedupeRows(items: KinshipRow[]): KinshipRow[] {
  const map = new Map<string, KinshipRow>()
  for (const row of items) {
    const key = `${row.related_person_id}:${row.relation_type}`
    const existing = map.get(key)
    if (!existing || (existing.is_inferred && !row.is_inferred)) map.set(key, row)
  }
  return [...map.values()]
}

type Focus = { id: string; name: string; gender?: string | null }

function KinNode({ row, onSelect }: { row: KinshipRow; onSelect: (focus: Focus) => void }) {
  return <button className={`kin-node${row.gender === 'female' ? ' female' : ''}`} type="button" data-person-id={row.related_person_id} onClick={() => onSelect({ id: row.related_person_id, name: row.full_name, gender: row.gender })}>
    <Portrait className="kin-avatar" gender={row.gender} name={row.full_name} />
    <span className="kin-copy"><strong>{row.full_name}</strong><small>{relationLabel(row.relation_type, row.gender)}</small></span>
    {row.is_inferred && <span className="kin-auto" title="استنتجتها المنصة تلقائيًا">✦ تلقائي</span>}
    {row.relation_detail && <span className="kin-detail">{row.relation_detail}</span>}
  </button>
}

const PREVIEW_COUNT = 9

function KinGroup({ type, rows, onSelect, className = '', title }: { type: string; rows: KinshipRow[]; onSelect: (focus: Focus) => void; className?: string; title?: string }) {
  const [expanded, setExpanded] = useState(false)
  if (!rows.length) return null
  const visible = expanded || rows.length <= PREVIEW_COUNT + 1 ? rows : rows.slice(0, PREVIEW_COUNT)
  return <div className={`kin-group kin-${type} ${className}`}>
    <div className="kin-group-title"><span>{title || groupTitles[type] || 'صلة قرابة'}</span><b>{rows.length}</b></div>
    <div className="kin-nodes" data-count={Math.min(visible.length, 6)}>{visible.map((row) => <KinNode key={`${row.relation_type}-${row.related_person_id}`} row={row} onSelect={onSelect} />)}</div>
    {visible.length < rows.length && <button className="kin-more" type="button" onClick={() => setExpanded(true)}>عرض الكل ({rows.length})</button>}
  </div>
}

/** One parent with their own father and mother directly above, so it is clear whose parents they are. */
function KinBranch({ side, parent, elders, onSelect }: { side: 'father' | 'mother'; parent: KinshipRow; elders: KinshipRow[]; onSelect: (focus: Focus) => void }) {
  const owner = side === 'father' ? 'الأب' : 'الأم'
  const title = elders.length === 2 ? `والدا ${owner}` : elders[0]?.gender === 'female' ? `والدة ${owner}` : `والد ${owner}`
  return <div className={`kin-branch kin-branch-${side}`}>
    {elders.length > 0 && <>
      <div className="kin-group-title"><span>{title}</span></div>
      <div className="kin-nodes kin-elders">{elders.map((row) => <KinNode key={row.related_person_id} row={row} onSelect={onSelect} />)}</div>
      <i className="kin-branch-stem" aria-hidden="true" />
    </>}
    <KinNode row={parent} onSelect={onSelect} />
  </div>
}

const extendedTypes = ['paternal_uncle','paternal_aunt','maternal_uncle','maternal_aunt','paternal_parent_sibling','maternal_parent_sibling','parent_sibling','paternal_uncle_child','paternal_aunt_child','maternal_uncle_child','maternal_aunt_child','cousin','nephew','niece','great_grandparent','great_grandchild','guardian','other']

const parentRank = (row: KinshipRow) => row.gender === 'male' ? 0 : 1

/**
 * Vertical family tree: elders above, children below, one screen wide.
 * Tapping a relative moves the tree to that person; the profile opens from the centre card.
 */
export default function KinshipRelationshipNetwork({ personId, personName, personGender, onOpenPerson }: Props) {
  const [focus, setFocus] = useState<Focus>({ id: personId, name: personName, gender: personGender })
  const [shown, setShown] = useState<{ focus: Focus; rows: KinshipRow[] } | null>(null)
  const [loading, setLoading] = useState(true)
  const [siblingsOpen, setSiblingsOpen] = useState(false)
  const [smartAvailable, setSmartAvailable] = useState(true)
  const [extendedAvailable, setExtendedAvailable] = useState(true)
  const selfRef = useRef<HTMLDivElement | null>(null)
  const movedRef = useRef(false)

  useEffect(() => { movedRef.current = false; setFocus({ id: personId, name: personName, gender: personGender }) }, [personId, personName, personGender])

  useEffect(() => {
    let cancelled = false
    async function load() {
      if (!supabase) { setLoading(false); return }
      const seen = known<KinshipRow[]>(`tree:${focus.id}`)
      if (seen) setShown({ focus, rows: seen })
      setLoading(!seen)

      const [smart, extended] = await Promise.all([
        loadKinship(focus.id),
        supabase.rpc('get_person_extended_kinship', { p_person_id: focus.id }),
      ])
      const extendedRows = extended.error ? [] : (extended.data ?? []) as KinshipRow[]

      if (!cancelled && !smart.error) {
        const rows = dedupeRows([...(smart.data ?? []) as KinshipRow[], ...extendedRows])
        keep(`tree:${focus.id}`, rows)
        rememberPeople(rows.map((row) => ({ id: row.related_person_id, name: row.full_name, gender: row.gender })))
        setShown({ focus, rows })
        setSmartAvailable(true)
        setExtendedAvailable(!extended.error)
        setLoading(false)
        return
      }

      const fallback = await supabase.from('person_relationships')
        .select('source_person_id,target_person_id,relation_type,notes,source:people!person_relationships_source_person_id_fkey(id,full_name,gender),target:people!person_relationships_target_person_id_fkey(id,full_name,gender)')
        .eq('status', 'approved').or(`source_person_id.eq.${focus.id},target_person_id.eq.${focus.id}`)
      if (cancelled) return
      const mapped: KinshipRow[] = (fallback.data ?? []).flatMap((relation): KinshipRow[] => {
        const selectedIsSource = relation.source_person_id === focus.id
        const other = relatedPerson((selectedIsSource ? relation.target : relation.source) as DirectRelatedPerson)
        if (!other?.id || !other.full_name) return []
        let canonicalType = relation.relation_type
        if (relation.relation_type === 'parent') canonicalType = selectedIsSource ? 'child' : 'parent'
        if (relation.relation_type === 'child') canonicalType = selectedIsSource ? 'parent' : 'child'
        return [{ related_person_id: other.id, full_name: other.full_name, gender: other.gender ?? null, relation_type: canonicalType, relation_detail: relation.notes ?? null, is_inferred: false, shared_parent_count: null }]
      })
      setShown({ focus, rows: dedupeRows([...mapped, ...extendedRows]) })
      setSmartAvailable(false)
      setExtendedAvailable(!extended.error)
      setLoading(false)
    }
    void load(); return () => { cancelled = true }
  }, [focus])

  useEffect(() => {
    if (!shown || !movedRef.current) return
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    selfRef.current?.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' })
  }, [shown])

  const grouped = useMemo(() => {
    const map = new Map<string, KinshipRow[]>()
    for (const row of shown?.rows ?? []) { const bucket = map.get(row.relation_type) ?? []; bucket.push(row); map.set(row.relation_type, bucket) }
    map.get('parent')?.sort((a, b) => parentRank(a) - parentRank(b))
    map.get('grandparent')?.sort((a, b) => parentRank(a) - parentRank(b))
    return map
  }, [shown])

  function select(next: Focus) {
    movedRef.current = true
    setSiblingsOpen(false)
    setFocus(next)
  }

  const of = (type: string) => grouped.get(type) ?? []
  const hasExtended = extendedTypes.some((type) => of(type).length > 0)
  const current = shown?.focus ?? focus
  const siblings = of('sibling')
  const parents = of('parent')
  const grandparents = of('grandparent')
  const father = parents.length <= 2 ? parents.find((row) => row.gender === 'male') : undefined
  const mother = parents.length <= 2 ? parents.find((row) => row.gender === 'female') : undefined
  const fatherSide = grandparents.filter((row) => row.relation_detail === 'من جهة الأب')
  const motherSide = grandparents.filter((row) => row.relation_detail === 'من جهة الأم')
  const unplacedGrandparents = grandparents.filter((row) => !fatherSide.includes(row) && !motherSide.includes(row))

  return <>
    {!shown ? <div className="empty-state compact">جارٍ رسم الشجرة…</div> : <>
      <div className={`kinship-map door-tree${loading ? ' is-moving' : ''}`} key={current.id} aria-busy={loading}>
        {father && mother && grandparents.length > 0 ? <>
          <KinGroup type="grandparent" rows={unplacedGrandparents} onSelect={select} />
          <div className="kin-ancestry">
            <KinBranch side="father" parent={father} elders={fatherSide} onSelect={select} />
            <KinBranch side="mother" parent={mother} elders={motherSide} onSelect={select} />
          </div>
        </> : <>
          <KinGroup type="grandparent" rows={grandparents} onSelect={select} title={father && !mother ? 'والدا الأب' : mother && !father ? 'والدا الأم' : undefined} />
          <KinGroup type="parent" rows={parents} onSelect={select} className="kin-top" />
        </>}

        <div className="kin-self" ref={selfRef} data-person-id={current.id}>
          <Portrait className="kin-self-ring" gender={current.gender} name={current.name} />
          <strong>{current.name}</strong>
          <div className="kin-self-actions">
            <button type="button" onClick={() => onOpenPerson(current.id)}>فتح الملف</button>
            {current.id !== personId && <button type="button" onClick={() => select({ id: personId, name: personName, gender: personGender })}>رجوع إلى {shortName(personName)}</button>}
          </div>
        </div>

        {siblings.length > 0 && <div className={`kin-siblings${siblingsOpen ? ' open' : ''}`}>
          <button className="kin-siblings-toggle" type="button" aria-expanded={siblingsOpen} onClick={() => setSiblingsOpen((value) => !value)}>
            {siblingsOpen ? 'إخفاء الإخوة والأخوات' : `الإخوة والأخوات (${siblings.length})`}
          </button>
          <KinGroup type="sibling" rows={siblings} onSelect={select} />
        </div>}

        <KinGroup type="spouse" rows={of('spouse')} onSelect={select} title={of('spouse')[0]?.gender === 'male' ? 'الزوج' : of('spouse').length > 1 ? 'الزوجات' : 'الزوجة'} />
        <KinGroup type="child" rows={of('child')} onSelect={select} className="kin-bottom" />
        <KinGroup type="grandchild" rows={of('grandchild')} onSelect={select} />
        {!shown.rows.length && <p className="door-tree-empty">لم تُسجّل علاقات لهذا الشخص بعد. أضف الأب أو الأم مرة واحدة، وستظهر بقية القرابات وحدها.</p>}
      </div>
      {hasExtended && <details className="kin-extended-panel" key={`more-${current.id}`}>
        <summary><h3>بقية الأقارب</h3><small>الأعمام والأخوال وأبناؤهم</small></summary>
        <div className="kin-extended-grid">{extendedTypes.map((type) => <KinGroup key={type} type={type} rows={of(type)} onSelect={select} />)}</div>
      </details>}
    </>}
    {!smartAvailable && <div className="kinship-update-note">شغّل أحدث <code>supabase/SETUP.sql</code> لتفعيل الاستنتاج الأساسي للقرابة.</div>}
    {!extendedAvailable && <div className="kinship-update-note extended-note">لتفعيل العم والعمة والخال والخالة وأبناءهم شغّل <code>supabase/migrations/202608070009_extended_parent_sibling_kinship.sql</code> مرة واحدة.</div>}
  </>
}
