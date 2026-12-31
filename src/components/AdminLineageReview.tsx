import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { normalizeArabicSearch } from '../lib/arabicSearch'
import { arabicCount, shortName } from '../lib/arabicText'
import { supabase } from '../lib/supabase'
import { Face, FixScreen, link, linked, Pick, readSkipped, saveSkipped, SolutionCard, useAdmin, useAdminTabs, Who, type Act, type Notice, type Person, type Slot, type Solution } from './FixCards'
import PeoplePicker from './PeoplePicker'

type Choice = { slot: Slot; child: Person; options: Person[] }
type Twin = Person & { children: number; links: number }
type Report = {
  solutions: Solution[]; choices: Choice[]; genders: { person: Person; likely: 'male' | 'female' | null; children: Person[] }[]
  motherless: { father: Person; children: Person[] }[]; fatherless: { child: Person; mother: Person }[]
  twins: { a: Twin; b: Twin }[]; conflicts: { person: Person; parents: Person[] }[]
}
type Tab = 'solutions' | 'choices' | 'missing' | 'twins' | 'conflicts'

const PAGE = 12
const kids = (count: number) => arabicCount(count, { one: 'شخص واحد', two: 'شخصان', few: 'أشخاص', many: 'شخصًا' })
function GenderCard({ item, onDone, onFail }: Act & { item: Report['genders'][number] }) {
  const [busy, setBusy] = useState(false)
  async function set(gender: 'male' | 'female') {
    setBusy(true)
    const { data, error } = await supabase!.from('people').update({ gender }).eq('id', item.person.id).is('gender', null).select('id')
    setBusy(false)
    if (error || !data?.length) { console.error('gender not saved', error); onFail('تعذر الحفظ. حاول مرة أخرى.'); return }
    onDone([`gender:${item.person.id}`], `حُفظ نوع ${shortName(item.person.name)}.`)
  }
  const buttons = (['male', 'female'] as const).map((gender) => <button key={gender} className={item.likely === gender ? 'is-main' : ''} type="button" disabled={busy} onClick={() => void set(gender)}>{gender === 'male' ? 'ذكر' : 'أنثى'}</button>)
  return <li className="fix-card">
    <Who person={item.person} note="لم يُحدد: ذكر أم أنثى" />
    <p className="fix-why">{item.likely === 'male' ? 'الأرجح أنه ذكر، فاسمه يأتي بعد أسماء أبنائه' : item.likely === 'female' ? 'الأرجح أنها أنثى، فزوجها مسجل' : 'اختر النوع'}. بعدها يُحسب نسب أبنائه صحيحًا.</p>
    <div className="fix-actions">{item.likely === 'female' ? buttons.reverse() : buttons}</div>
  </li>
}

function ChoiceCard({ item, onDone, onSkip, onFail }: Act & { item: Choice }) {
  const [picked, setPicked] = useState('')
  const [busy, setBusy] = useState(false)
  async function approve() {
    setBusy(true)
    const done = await link([item.child.id], picked, item.slot)
    setBusy(false)
    if (done.length) onDone([`choice:${item.slot}:${item.child.id}`], linked(1, item.slot, item.options.find((option) => option.id === picked)!.name))
    else onFail('تعذر الربط. راجع ملف الشخص.')
  }
  return <li className="fix-card">
    <Who person={item.child} note={item.slot === 'father' ? 'من أبوه؟' : 'من أمه؟'} />
    <div className="fix-options" role="radiogroup" aria-label={item.slot === 'father' ? 'الأب' : 'الأم'}>{item.options.map((option) => <button key={option.id} type="button" role="radio" aria-checked={picked === option.id} onClick={() => setPicked(option.id)}><i aria-hidden="true" /><Face person={option} small /><span>{option.name}</span></button>)}</div>
    <div className="fix-actions"><button className="is-main" type="button" disabled={busy || !picked} onClick={() => void approve()}>{busy ? 'جارٍ الربط…' : 'اربطه'}</button><button type="button" disabled={busy} onClick={() => onSkip([`choice:${item.slot}:${item.child.id}`])}>لا أحد منهم</button></div>
  </li>
}

function MissingCard({ known, slot, people, onDone, onFail }: Act & { known: Person; slot: Slot; people: Person[] }) {
  const [open, setOpen] = useState(false)
  const [fresh, setFresh] = useState(false)
  const [chosen, setChosen] = useState(() => new Set(people.map((child) => child.id)))
  const [parent, setParent] = useState<{ id: string; name: string }>({ id: '', name: '' })
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const mother = slot === 'mother'
  async function save() {
    const ids = people.filter((child) => chosen.has(child.id)).map((child) => child.id)
    setBusy(true)
    let parentId = parent.id
    let done: string[] = []
    if (fresh) {
      const { data, error } = await supabase!.rpc('create_person_in_context', { p_full_name: name.trim(), p_gender: mother ? 'female' : 'male', p_family_id: null, p_anchor_person_id: ids[0], p_relation_slot: slot })
      if (error || !data) { console.error('parent not created', error); setBusy(false); onFail('تعذر حفظ الاسم. حاول مرة أخرى.'); return }
      parentId = data as string
      done = [ids[0]]
    }
    done = [...done, ...await link(ids.slice(done.length), parentId, slot)]
    setBusy(false)
    if (done.length) onDone(done.map((id) => `${slot}?:${id}`), linked(done.length, slot, fresh ? name : parent.name))
    if (done.length < ids.length) onFail('لم يُربط بعضهم. راجع ملفاتهم.')
  }
  return <li className="fix-card">
    <Who person={known} note={mother ? `${kids(people.length)} من أبنائه بلا أم مسجلة` : `أم ${shortName(people[0].name)}، والأب غير مسجل`} />
    {!open ? <><p className="fix-names">{people.slice(0, 4).map((child) => shortName(child.name)).join('، ')}{people.length > 4 && ` و${people.length - 4} غيرهم`}</p><div className="fix-actions"><button type="button" onClick={() => setOpen(true)}>{mother ? 'حدد الأم' : 'حدد الأب'}</button></div></> : <>
      {people.length > 1 && <Pick people={people} chosen={chosen} onChange={setChosen} />}
      {fresh ? <label className="fix-name"><span>{mother ? 'اسم الأم كاملًا' : 'اسم الأب كاملًا'}</span><input value={name} maxLength={160} autoComplete="off" onChange={(event) => setName(event.target.value)} /></label>
        : <PeoplePicker searchMode="broad" label={mother ? 'الأم من السجل' : 'الأب من السجل'} value={parent.id} genderFilter={mother ? 'female' : 'male'} onChange={(id, person) => setParent({ id, name: person?.full_name ?? '' })} />}
      <button className="fix-swap" type="button" onClick={() => setFresh(!fresh)}>{fresh ? (mother ? 'اخترها من السجل' : 'اختره من السجل') : mother ? 'غير موجودة؟ أضف اسمها' : 'غير موجود؟ أضف اسمه'}</button>
      <div className="fix-actions"><button className="is-main" type="button" disabled={busy || !chosen.size || (fresh ? name.trim().length < 3 : !parent.id)} onClick={() => void save()}>{busy ? 'جارٍ الحفظ…' : 'احفظ'}</button><button type="button" disabled={busy} onClick={() => setOpen(false)}>إلغاء</button></div>
    </>}
  </li>
}

function TwinCard({ item, onSkip }: Act & { item: { a: Twin; b: Twin } }) {
  const [first, second] = item.a.links >= item.b.links ? [item.a, item.b] : [item.b, item.a]
  const note = (person: Twin) => `${person.children ? arabicCount(person.children, { one: 'ابن واحد', two: 'ابنان', few: 'أبناء', many: 'ابنًا' }) : 'بلا أبناء'}، ${arabicCount(person.links, { one: 'صلة واحدة', two: 'صلتان', few: 'صلات', many: 'صلة' })}`
  return <li className="fix-card">
    <Who person={first} note={note(first)}>{first.links > second.links && <b className="fix-level is-strong">الأكمل</b>}</Who>
    <Who person={second} note={note(second)} />
    <p className="fix-why">{first.links > second.links ? 'لو كانا شخصًا واحدًا، انقل ما ينقص إلى السجل الأكمل، ثم أرشف الآخر من ملفه.' : 'افتح الملفين وقارن بينهما قبل أرشفة أحدهما.'}</p>
    <div className="fix-actions"><button type="button" onClick={() => onSkip([`twin:${item.a.id}:${item.b.id}`])}>شخصان مختلفان</button></div>
  </li>
}

export default function AdminLineageReview() {
  const admin = useAdmin()
  const [open, setOpen] = useState(false)
  const tabs = useAdminTabs(admin)
  const [report, setReport] = useState<Report | null>(null)
  const [failed, setFailed] = useState(false)
  const [gone, setGone] = useState(() => new Set<string>())
  const [skipped, setSkipped] = useState(readSkipped)
  const [tab, setTab] = useState<Tab>('solutions')
  const [search, setSearch] = useState('')
  const [shown, setShown] = useState(PAGE)
  const [notice, setNotice] = useState<Notice | null>(null)

  const load = useCallback(async () => {
    setFailed(false)
    const { data, error } = await supabase!.rpc('get_lineage_solutions_v1')
    const parts: (keyof Report)[] = ['solutions', 'choices', 'genders', 'motherless', 'fatherless', 'twins', 'conflicts']
    if (error || !parts.every((part) => Array.isArray((data as Report | null)?.[part]))) { console.error('lineage review not loaded', error); setFailed(true); return }
    setReport(data as Report)
    setGone(new Set())
  }, [])

  useEffect(() => { if (admin && (tabs || open) && !report && !failed) void load() }, [admin, tabs, open, report, failed, load])
  useEffect(() => { setShown(PAGE) }, [tab, search])
  const act: Act = {
    onDone: (keys, words) => { setGone((current) => new Set([...current, ...keys])); setNotice({ words, bad: false }) },
    onFail: (words) => setNotice({ words, bad: true }),
    onSkip: (keys) => setSkipped((current) => { const next = new Set([...current, ...keys]); saveSkipped(next); return next }),
  }

  const lists = useMemo(() => {
    const out = (key: string) => gone.has(key) || skipped.has(key)
    const term = normalizeArabicSearch(search)
    const fits = (...people: Person[]) => !term || people.some((person) => normalizeArabicSearch(person.name).includes(term))
    const empty: Record<Tab, { key: string; view: ReactNode }[]> = { solutions: [], choices: [], missing: [], twins: [], conflicts: [] }
    if (!report) return empty
    for (const item of report.genders) if (!out(`gender:${item.person.id}`) && fits(item.person, ...item.children)) empty.solutions.push({ key: item.person.id, view: <GenderCard key={item.person.id} item={item} {...act} /> })
    for (const item of report.solutions) {
      const children = item.children.filter((child) => !out(`${item.slot}:${item.parent.id}:${child.id}`))
      const key = `${item.slot}${item.parent.id}${children.map((child) => child.id).join()}`
      if (children.length && fits(item.parent, ...children)) empty.solutions.push({ key, view: <SolutionCard key={key} item={{ ...item, children }} {...act} /> })
    }
    for (const item of report.choices) if (!out(`choice:${item.slot}:${item.child.id}`) && fits(item.child, ...item.options)) empty.choices.push({ key: item.child.id + item.slot, view: <ChoiceCard key={item.child.id + item.slot} item={item} {...act} /> })
    for (const item of report.fatherless) if (!out(`father?:${item.child.id}`) && fits(item.child, item.mother)) empty.missing.push({ key: item.child.id, view: <MissingCard key={item.child.id} known={item.mother} slot="father" people={[item.child]} {...act} /> })
    for (const item of report.motherless) {
      const people = item.children.filter((child) => !out(`mother?:${child.id}`))
      const key = item.father.id + people.length
      if (people.length && fits(item.father, ...people)) empty.missing.push({ key, view: <MissingCard key={key} known={item.father} slot="mother" people={people} {...act} /> })
    }
    for (const item of report.twins) if (!out(`twin:${item.a.id}:${item.b.id}`) && fits(item.a, item.b)) empty.twins.push({ key: item.a.id + item.b.id, view: <TwinCard key={item.a.id + item.b.id} item={item} {...act} /> })
    for (const item of report.conflicts) if (fits(item.person, ...item.parents)) empty.conflicts.push({ key: item.person.id, view: <li className="fix-card" key={item.person.id}><Who person={item.person} note="له أكثر من أب أو أكثر من أم" /><p className="fix-why">المسجلون: {item.parents.map((parent) => parent.name).join('، ')}. افتح ملفه واحذف الصلة الخطأ.</p></li> })
    return empty
  // `act` only wraps state setters.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report, gone, skipped, search])

  if (!admin) return null
  const names: [Tab, string][] = [['solutions', 'حلول جاهزة'], ['choices', 'اختر بنفسك'], ['missing', 'والد ناقص'], ['twins', 'سجل مكرر'], ['conflicts', 'تعارض']]
  const list = lists[tab]
  const all = names.reduce((sum, [key]) => sum + lists[key].length, 0)

  return <>
    {tabs && createPortal(<button type="button" className="lineage-review-admin-tab" onClick={() => setOpen(true)}>مراجعة النسب{report && all > 0 && <span>{all}</span>}</button>, tabs)}
    <FixScreen title="مراجعة النسب" name="lineage-fix-screen" closeClass="lineage-review-close" open={open} onClose={() => setOpen(false)} notice={notice} onNotice={setNotice}>
        {!report ? failed ? <div className="kin-none"><p>تعذر فحص السجل. تأكد من الاتصال.</p><button type="button" onClick={() => void load()}>أعد المحاولة</button></div> : <div className="fix-wait" role="status" aria-label="جارٍ فحص السجل"><span /><span /><span /></div> : <>
          <p className="fix-intro">{lists.solutions.length ? 'هذه حلول وجدناها من الأسماء والصلات المسجلة. لا يُربط أحد إلا بموافقتك.' : 'لا توجد حلول جاهزة الآن. كلما اكتملت البيانات ظهر غيرها.'}</p>
          <div className="fix-tabs" role="tablist" aria-label="نوع المراجعة">{names.filter(([key]) => key === 'solutions' || lists[key].length > 0 || key === tab).map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>{label}<span>{lists[key].length}</span></button>)}</div>
          <input className="elders-search" type="search" value={search} aria-label="ابحث باسم شخص" placeholder="ابحث باسم شخص" onChange={(event) => setSearch(event.target.value)} />
          {list.length ? <ul className="fix-list">{list.slice(0, shown).map((item) => item.view)}</ul> : <div className="kin-none"><p>{search ? `لا يوجد هنا اسم «${search.trim()}».` : 'لا شيء هنا يحتاج مراجعة.'}</p></div>}
          {list.length > shown && <button className="fix-more" type="button" onClick={() => setShown(shown + PAGE)}>اعرض المزيد ({list.length - shown})</button>}
          {gone.size > 0 && <button className="fix-more" type="button" onClick={() => { setNotice(null); void load() }}>ابحث عن حلول جديدة</button>}
        </>}
    </FixScreen>
  </>
}
