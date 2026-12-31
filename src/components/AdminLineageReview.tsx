import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { normalizeArabicSearch } from '../lib/arabicSearch'
import { arabicCount, shortName } from '../lib/arabicText'
import { supabase } from '../lib/supabase'
import { Portrait } from './Heritage'
import PeoplePicker from './PeoplePicker'

type Person = { id: string; name: string; gender: 'male' | 'female' | null; photo: string | null }
type Slot = 'father' | 'mother'
type Solution = { slot: Slot; parent: Person; score: number; why: string[]; children: Person[] }
type Choice = { slot: Slot; child: Person; options: Person[] }
type Twin = Person & { children: number; links: number }
type Report = {
  solutions: Solution[]; choices: Choice[]; genders: { person: Person; likely: 'male' | 'female' | null; children: Person[] }[]
  motherless: { father: Person; children: Person[] }[]; fatherless: { child: Person; mother: Person }[]
  twins: { a: Twin; b: Twin }[]; conflicts: { person: Person; parents: Person[] }[]
}
type Tab = 'solutions' | 'choices' | 'missing' | 'twins' | 'conflicts'

const SKIPPED = 'sila:lineage-skipped'
const PAGE = 12
const readSkipped = () => { try { return new Set(JSON.parse(localStorage.getItem(SKIPPED) ?? '[]') as string[]) } catch { return new Set<string>() } }
const kids = (count: number) => arabicCount(count, { one: 'شخص واحد', two: 'شخصان', few: 'أشخاص', many: 'شخصًا' })
const linked = (count: number, slot: Slot, name: string) => `ربطنا ${arabicCount(count, { one: 'شخصًا واحدًا', two: 'شخصين', few: 'أشخاص', many: 'شخصًا' })} ${slot === 'father' ? 'بأبيهم' : 'بأمهم'} ${shortName(name)}.`

function reason({ slot, why, children }: Solution) {
  const many = children.length > 1
  const said: Record<string, string> = {
    name: many ? 'أسماؤهم تكتمل باسمه' : 'الاسم يكتمل باسمه',
    sibling: slot === 'father' ? (many ? 'إخوتهم مسجلون أبناءً له' : 'له إخوة مسجلون أبناءً له') : (many ? 'إخوتهم مسجلون أبناءً لها' : 'له إخوة مسجلون أبناءً لها'),
    brothers: 'بقية أبناء الأب مسجلون أبناءً لها',
    spouse: slot === 'father' ? 'زوج الأم المسجل' : 'زوجة الأب المسجلة',
  }
  return why.map((item) => said[item]).filter(Boolean).join('، و')
}
const strength = (score: number) => score >= 40 ? { word: 'قوي', tone: 'is-strong' } : score >= 25 ? { word: 'مرجّح', tone: 'is-likely' } : { word: 'محتمل', tone: 'is-maybe' }

function openPerson(id: string) {
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = `/person/${id}`
  window.location.assign(url.toString())
}

function Face({ person, small }: { person: Person; small?: boolean }) {
  const name = small ? 'fix-face is-small' : 'fix-face'
  return person.photo ? <span className={name}><img src={person.photo} alt="" loading="lazy" referrerPolicy="no-referrer" /></span> : <Portrait className={name} gender={person.gender} name={person.name} />
}
function Who({ person, note, children }: { person: Person; note: string; children?: ReactNode }) {
  return <button className="fix-who" type="button" onClick={() => openPerson(person.id)}><Face person={person} /><span><strong>{person.name}</strong><small>{note}</small></span>{children}</button>
}
function Pick({ people, chosen, onChange }: { people: Person[]; chosen: Set<string>; onChange: (next: Set<string>) => void }) {
  return <div className="fix-pick">{people.map((person) => <label key={person.id}><input type="checkbox" checked={chosen.has(person.id)} onChange={() => { const next = new Set(chosen); if (!next.delete(person.id)) next.add(person.id); onChange(next) }} /><i aria-hidden="true" /><span>{person.name}</span></label>)}</div>
}

/** One relation at a time, so a refused one does not lose the others. Returns who was linked. */
async function link(children: string[], parent: string, slot: Slot) {
  const done: string[] = []
  for (const child of children) {
    const { error } = await supabase!.rpc('link_person_in_context', { p_anchor_person_id: child, p_existing_person_id: parent, p_relation_slot: slot })
    if (error) console.error('parent not linked', child, error)
    else done.push(child)
  }
  return done
}

type Act = { onDone: (keys: string[], words: string) => void; onSkip: (keys: string[]) => void; onFail: (words: string) => void }

function SolutionCard({ item, onDone, onSkip, onFail }: Act & { item: Solution }) {
  const [chosen, setChosen] = useState(() => new Set(item.children.map((child) => child.id)))
  const [busy, setBusy] = useState(false)
  const level = strength(item.score)
  const father = item.slot === 'father'
  const key = (id: string) => `${item.slot}:${item.parent.id}:${id}`
  async function approve() {
    setBusy(true)
    const picked = item.children.filter((child) => chosen.has(child.id))
    const done = await link(picked.map((child) => child.id), item.parent.id, item.slot)
    setBusy(false)
    if (done.length) onDone(done.map(key), linked(done.length, item.slot, item.parent.name))
    if (done.length < picked.length) onFail(`لم يُربط: ${picked.filter((child) => !done.includes(child.id)).map((child) => child.name).join('، ')}. راجع ملفاتهم.`)
  }
  return <li className="fix-card">
    <Who person={item.parent} note={`${father ? 'أب' : 'أم'} مقترح${father ? '' : 'ة'}`}><b className={`fix-level ${level.tone}`}>{level.word}</b></Who>
    <p className="fix-why">{reason(item)}.</p>
    <h3>{father ? 'أبناؤه' : 'أبناؤها'}</h3>
    <Pick people={item.children} chosen={chosen} onChange={setChosen} />
    <div className="fix-actions"><button className="is-main" type="button" disabled={busy || !chosen.size} onClick={() => void approve()}>{busy ? 'جارٍ الربط…' : chosen.size > 1 ? `اربطهم (${chosen.size})` : 'اربطه'}</button><button type="button" disabled={busy} onClick={() => onSkip(item.children.map((child) => key(child.id)))}>{father ? (item.children.length > 1 ? 'ليس أباهم' : 'ليس أباه') : item.children.length > 1 ? 'ليست أمهم' : 'ليست أمه'}</button></div>
  </li>
}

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

function useAdmin() {
  const [admin, setAdmin] = useState(false)
  useEffect(() => {
    if (!supabase) return
    let current = true
    const know = async (id: string | undefined) => {
      const { data } = id ? await supabase!.from('profiles').select('role,account_status').eq('id', id).maybeSingle() : { data: null }
      if (current) setAdmin(data?.account_status === 'active' && ['admin', 'super_admin'].includes(data?.role ?? ''))
    }
    void supabase.auth.getSession().then(({ data }) => know(data.session?.user.id))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => { window.setTimeout(() => { void know(session?.user.id) }, 0) })
    return () => { current = false; subscription.unsubscribe() }
  }, [])
  return admin
}

export default function AdminLineageReview() {
  const admin = useAdmin()
  const [open, setOpen] = useState(false)
  const [tabs, setTabs] = useState<HTMLElement | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [failed, setFailed] = useState(false)
  const [gone, setGone] = useState(() => new Set<string>())
  const [skipped, setSkipped] = useState(readSkipped)
  const [tab, setTab] = useState<Tab>('solutions')
  const [search, setSearch] = useState('')
  const [shown, setShown] = useState(PAGE)
  const [notice, setNotice] = useState<{ words: string; bad: boolean } | null>(null)

  const load = useCallback(async () => {
    setFailed(false)
    const { data, error } = await supabase!.rpc('get_lineage_solutions_v1')
    const parts: (keyof Report)[] = ['solutions', 'choices', 'genders', 'motherless', 'fatherless', 'twins', 'conflicts']
    if (error || !parts.every((part) => Array.isArray((data as Report | null)?.[part]))) { console.error('lineage review not loaded', error); setFailed(true); return }
    setReport(data as Report)
    setGone(new Set())
  }, [])

  useEffect(() => {
    if (!admin) { setTabs(null); return }
    const locate = () => setTabs(document.querySelector<HTMLElement>('.admin-console-tabs'))
    locate()
    const observer = new MutationObserver(locate)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [admin])
  useEffect(() => { if (admin && (tabs || open) && !report && !failed) void load() }, [admin, tabs, open, report, failed, load])
  useEffect(() => { setShown(PAGE) }, [tab, search])
  useEffect(() => {
    if (!open) return
    const overflow = document.body.style.overflow
    const leave = () => setOpen(false)
    document.body.style.overflow = 'hidden'
    window.addEventListener('popstate', leave)
    return () => { document.body.style.overflow = overflow; window.removeEventListener('popstate', leave) }
  }, [open])

  // The sections menu leaves its own address first; closed before that, it would open this again.
  const close = () => window.setTimeout(() => setOpen(false), 40)

  const act: Act = {
    onDone: (keys, words) => { setGone((current) => new Set([...current, ...keys])); setNotice({ words, bad: false }) },
    onFail: (words) => setNotice({ words, bad: true }),
    onSkip: (keys) => setSkipped((current) => { const next = new Set([...current, ...keys]); try { localStorage.setItem(SKIPPED, JSON.stringify([...next])) } catch { /* only on this device */ } return next }),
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
    {open && createPortal(<section className="fix-screen" role="dialog" aria-modal="true" aria-label="مراجعة النسب">
      <header className="fix-head"><button type="button" className="lineage-review-close" onClick={close} aria-label="رجوع"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></button><strong>مراجعة النسب</strong></header>
      <div className="fix-body">
        {!report ? failed ? <div className="kin-none"><p>تعذر فحص السجل. تأكد من الاتصال.</p><button type="button" onClick={() => void load()}>أعد المحاولة</button></div> : <div className="fix-wait" role="status" aria-label="جارٍ فحص السجل"><span /><span /><span /></div> : <>
          <p className="fix-intro">{lists.solutions.length ? 'هذه حلول وجدناها من الأسماء والصلات المسجلة. لا يُربط أحد إلا بموافقتك.' : 'لا توجد حلول جاهزة الآن. كلما اكتملت البيانات ظهر غيرها.'}</p>
          <div className="fix-tabs" role="tablist" aria-label="نوع المراجعة">{names.filter(([key]) => key === 'solutions' || lists[key].length > 0 || key === tab).map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>{label}<span>{lists[key].length}</span></button>)}</div>
          <input className="elders-search" type="search" value={search} aria-label="ابحث باسم شخص" placeholder="ابحث باسم شخص" onChange={(event) => setSearch(event.target.value)} />
          {list.length ? <ul className="fix-list">{list.slice(0, shown).map((item) => item.view)}</ul> : <div className="kin-none"><p>{search ? `لا يوجد هنا اسم «${search.trim()}».` : 'لا شيء هنا يحتاج مراجعة.'}</p></div>}
          {list.length > shown && <button className="fix-more" type="button" onClick={() => setShown(shown + PAGE)}>اعرض المزيد ({list.length - shown})</button>}
          {gone.size > 0 && <button className="fix-more" type="button" onClick={() => { setNotice(null); void load() }}>ابحث عن حلول جديدة</button>}
        </>}
      </div>
      {notice && <div className={`fix-notice${notice.bad ? ' is-bad' : ''}`} role="status"><span>{notice.words}</span><button type="button" onClick={() => setNotice(null)} aria-label="إغلاق">×</button></div>}
    </section>, document.body)}
  </>
}
