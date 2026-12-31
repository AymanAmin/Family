import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { normalizeArabicSearch } from '../lib/arabicSearch'
import { descendantsCount, generationsCount, shortName } from '../lib/arabicText'
import { supabase } from '../lib/supabase'
import { FixScreen, readSkipped, saveSkipped, SolutionCard, useAdmin, useAdminTabs, Who, type Act, type Notice, type Person, type Solution } from './FixCards'

type Family = { id: string; name: string; root: Person }
type Root = { top: Person; people: number; generations: number; children: string[]; families?: Family[] }
type Report = { decisions: Root[]; unnamed: Root[]; families: Root[] }
type Tab = 'decisions' | 'unnamed' | 'families'

const PAGE = 12
const size = (root: Root) => `${descendantsCount(root.people)}، ${generationsCount(root.generations)}`
const own = (root: Root) => `عائلة ${root.top.name}`
const names = (list: string[]) => list.slice(0, 4).map(shortName).join('، ') + (list.length > 4 ? ` و${list.length - 4} غيرهم` : '')
type Settle = (root: Root, name: string, words: string) => Promise<boolean>

function NameField({ value, choices, onChange }: { value: string; choices: string[]; onChange: (value: string) => void }) {
  return <>
    <label className="fix-name"><span>اسم العائلة</span><input value={value} maxLength={120} autoComplete="off" onChange={(event) => onChange(event.target.value)} /></label>
    {choices.length > 1 && <div className="area-known fix-names-known" aria-label="أسماء مقترحة">{choices.map((choice) => <button key={choice} type="button" aria-pressed={value.trim() === choice} onClick={() => onChange(choice)}>{choice}</button>)}</div>}
  </>
}

function DecisionCard({ root, settle }: { root: Root; settle: Settle }) {
  const families = root.families ?? []
  const many = families.length > 1
  const [name, setName] = useState(own(root))
  const [busy, setBusy] = useState(false)
  async function save() { setBusy(true); if (!await settle(root, name, many ? `صارت كلها ${name.trim()}.` : `ارتفعت العائلة إلى ${shortName(root.top.name)}.`)) setBusy(false) }
  return <li className="fix-card">
    <Who person={root.top} note={size(root)} />
    <p className="fix-why">{many ? `هو الجد الأعلى لـ${families.length === 2 ? 'عائلتين مسجلتين' : `${families.length} عائلات مسجلة`}، فالأصح أن تكون عائلة واحدة:` : 'هو الجد الأعلى الآن، والعائلة ما زالت مسجلة على من تحته:'}</p>
    <ul className="fix-under">{families.map((family) => <li key={family.id}><strong>{family.name}</strong><span>مسجلة على {family.root.name}</span></li>)}</ul>
    <NameField value={name} choices={[...new Set([own(root), ...families.map((family) => family.name)])]} onChange={setName} />
    <p className="fix-names">من ينتمي إلى فرع من فروعها يبقى فيه.</p>
    <div className="fix-actions"><button className="is-main" type="button" disabled={busy || name.trim().length < 3} onClick={() => void save()}>{busy ? 'جارٍ الحفظ…' : many ? 'اجمعها في عائلة واحدة' : 'ارفعها إليه'}</button></div>
  </li>
}

function UnnamedCard({ root, settle, onSkip }: { root: Root; settle: Settle; onSkip: () => void }) {
  const [name, setName] = useState(own(root))
  const [busy, setBusy] = useState(false)
  async function save() { setBusy(true); if (!await settle(root, name, `سُجلت ${name.trim()}.`)) setBusy(false) }
  return <li className="fix-card">
    <Who person={root.top} note={size(root)} />
    <p className="fix-names">أبناؤه: {names(root.children)}</p>
    <NameField value={name} choices={[]} onChange={setName} />
    <div className="fix-actions"><button className="is-main" type="button" disabled={busy || name.trim().length < 3} onClick={() => void save()}>{busy ? 'جارٍ الحفظ…' : 'سجّل العائلة'}</button><button type="button" disabled={busy} onClick={onSkip}>ليس الآن</button></div>
  </li>
}

function FamilyCard({ root, settle }: { root: Root; settle: Settle }) {
  const current = root.families?.[0]?.name ?? ''
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(current)
  const [busy, setBusy] = useState(false)
  async function save() { setBusy(true); if (!await settle(root, name, `صار الاسم ${name.trim()}.`)) setBusy(false) }
  return <li className="fix-card">
    <Who person={{ ...root.top, name: current }} note={`${current === own(root) ? '' : `الجد ${root.top.name}، `}${size(root)}`} />
    {editing ? <><NameField value={name} choices={[...new Set([current, own(root)])]} onChange={setName} /><div className="fix-actions"><button className="is-main" type="button" disabled={busy || name.trim().length < 3 || name.trim() === current} onClick={() => void save()}>{busy ? 'جارٍ الحفظ…' : 'احفظ'}</button><button type="button" disabled={busy} onClick={() => { setEditing(false); setName(current) }}>إلغاء</button></div></>
      : <button className="fix-swap" type="button" onClick={() => setEditing(true)}>غيّر الاسم</button>}
  </li>
}

/** Each family under its highest recorded forefather, with the few that need a decision first. */
export default function AdminLineageStructure() {
  const admin = useAdmin()
  const tabs = useAdminTabs(admin)
  const [open, setOpen] = useState(false)
  const [report, setReport] = useState<Report | null>(null)
  const [fathers, setFathers] = useState<Solution[]>([])
  const [failed, setFailed] = useState(false)
  const [tab, setTab] = useState<Tab>('decisions')
  const [search, setSearch] = useState('')
  const [shown, setShown] = useState(PAGE)
  const [skipped, setSkipped] = useState(readSkipped)
  const [notice, setNotice] = useState<Notice | null>(null)

  const load = useCallback(async () => {
    setFailed(false)
    const { data, error } = await supabase!.rpc('get_family_roots_v1')
    const found = data as Report | null
    if (error || !Array.isArray(found?.decisions) || !Array.isArray(found?.unnamed) || !Array.isArray(found?.families)) { console.error('family roots not loaded', error); setFailed(true); return }
    setReport(found)
  }, [])
  // A father proposed for one of these men may join two families, so it belongs here as well.
  const loadFathers = useCallback(async () => {
    const { data, error } = await supabase!.rpc('get_lineage_solutions_v1')
    if (error) { console.error('proposed fathers not loaded', error); return }
    const all = (data as { solutions?: Solution[] } | null)?.solutions
    setFathers(Array.isArray(all) ? all.filter((item) => item.slot === 'father') : [])
  }, [])

  useEffect(() => { if (admin && (tabs || open) && !report && !failed) void load() }, [admin, tabs, open, report, failed, load])
  useEffect(() => { if (admin && open) void loadFathers() }, [admin, open, loadFathers])
  useEffect(() => { setShown(PAGE) }, [tab, search])

  const skip = (keys: string[]) => setSkipped((current) => { const next = new Set([...current, ...keys]); saveSkipped(next); return next })
  const settle: Settle = async (root, name, words) => {
    const { error } = await supabase!.rpc('settle_family_root_v1', { p_root_person_id: root.top.id, p_name: name.trim() })
    if (error) {
      console.error('family not settled', error)
      setNotice({ words: error.message.includes('NOT_TOP') ? 'أُضيف له أب قبل قليل، فلم يعد الجد الأعلى. حدّثنا القائمة.' : 'تعذر الحفظ. تأكد من الاتصال وحاول مرة أخرى.', bad: true })
      if (error.message.includes('NOT_TOP')) await load()
      return false
    }
    setNotice({ words, bad: false })
    await load()
    return true
  }
  const act: Act = {
    onDone: (_keys, words) => { setNotice({ words, bad: false }); void load(); void loadFathers() },
    onFail: (words) => setNotice({ words, bad: true }),
    onSkip: skip,
  }

  const lists = useMemo(() => {
    const term = normalizeArabicSearch(search)
    const fits = (root: Root) => !term || normalizeArabicSearch([root.top.name, ...root.children, ...(root.families ?? []).map((family) => family.name)].join(' ')).includes(term)
    const tops = new Set([...(report?.decisions ?? []), ...(report?.families ?? []), ...(report?.unnamed ?? [])].map((root) => root.top.id))
    return {
      fathers: fathers.map((item) => ({ ...item, children: item.children.filter((child) => tops.has(child.id) && !skipped.has(`father:${item.parent.id}:${child.id}`)) }))
        .filter((item) => item.children.length && (!term || normalizeArabicSearch([item.parent, ...item.children].map((person) => person.name).join(' ')).includes(term))),
      decisions: (report?.decisions ?? []).filter(fits), unnamed: (report?.unnamed ?? []).filter((root) => fits(root) && !skipped.has(`unnamed:${root.top.id}`)), families: (report?.families ?? []).filter(fits),
    }
  }, [report, fathers, skipped, search])

  if (!admin) return null
  const counts: Record<Tab, number> = { decisions: lists.decisions.length + lists.fathers.length, unnamed: lists.unnamed.length, families: lists.families.length }
  const cards = tab === 'decisions' ? [
    // Fathers first: one more generation up can change which name a family should carry.
    ...lists.fathers.map((item) => <SolutionCard key={item.parent.id + item.children.map((child) => child.id).join()} item={item} {...act} />),
    ...lists.decisions.map((root) => <DecisionCard key={root.top.id + (root.families ?? []).length} root={root} settle={settle} />),
  ] : tab === 'unnamed' ? lists.unnamed.map((root) => <UnnamedCard key={root.top.id} root={root} settle={settle} onSkip={() => skip([`unnamed:${root.top.id}`])} />)
    : lists.families.map((root) => <FamilyCard key={root.top.id + (root.families?.[0]?.name ?? '')} root={root} settle={settle} />)
  const says: Record<Tab, string> = {
    decisions: counts.decisions ? 'كل عائلة تُنسب إلى أعلى جد مسجل لها من جهة الرجال. هذه تحتاج موافقتك.' : 'كل العائلات منسوبة إلى أعلى جد مسجل.',
    unnamed: 'أجداد لهم ذرية مسجلة، ولم تُسمَّ عائلاتهم بعد. الأكبر أولًا.',
    families: 'العائلات المسجلة. اضغط على العائلة لتفتح ملف جدها.',
  }

  return <>
    {tabs && createPortal(<button type="button" className="lineage-structure-admin-tab" onClick={() => setOpen(true)}>أصول العائلات{counts.decisions > 0 && <span>{counts.decisions}</span>}</button>, tabs)}
    <FixScreen title="أصول العائلات" name="family-roots-screen" closeClass="lineage-structure-close" open={open} onClose={() => setOpen(false)} notice={notice} onNotice={setNotice}>
      {!report ? failed ? <div className="kin-none"><p>تعذر تحميل العائلات. تأكد من الاتصال.</p><button type="button" onClick={() => void load()}>أعد المحاولة</button></div> : <div className="fix-wait" role="status" aria-label="جارٍ التحميل"><span /><span /><span /></div> : <>
        <div className="fix-tabs" role="tablist" aria-label="العائلات">{([['decisions', 'تحتاج قرارك'], ['unnamed', 'بلا اسم'], ['families', 'المسجلة']] as const).map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>{label}<span>{counts[key]}</span></button>)}</div>
        <p className="fix-intro">{says[tab]}</p>
        <input className="elders-search" type="search" value={search} aria-label="ابحث عن عائلة" placeholder="اسم العائلة أو الجد أو أحد أبنائه" onChange={(event) => setSearch(event.target.value)} />
        {cards.length ? <ul className="fix-list">{cards.slice(0, shown)}</ul> : <div className="kin-none"><p>{search ? `لا توجد هنا نتيجة لـ«${search.trim()}».` : 'لا شيء هنا.'}</p></div>}
        {cards.length > shown && <button className="fix-more" type="button" onClick={() => setShown(shown + PAGE)}>اعرض المزيد ({cards.length - shown})</button>}
      </>}
    </FixScreen>
  </>
}
