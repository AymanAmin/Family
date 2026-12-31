import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { arabicCount, shortName } from '../lib/arabicText'
import { supabase } from '../lib/supabase'
import { Portrait } from './Heritage'

export type Person = { id: string; name: string; gender: 'male' | 'female' | null; photo: string | null }
export type Slot = 'father' | 'mother'
export type Solution = { slot: Slot; parent: Person; score: number; why: string[]; children: Person[] }
export const SKIPPED = 'sila:lineage-skipped'
export const readSkipped = () => { try { return new Set(JSON.parse(localStorage.getItem(SKIPPED) ?? '[]') as string[]) } catch { return new Set<string>() } }
export const saveSkipped = (keys: Set<string>) => { try { localStorage.setItem(SKIPPED, JSON.stringify([...keys])) } catch { /* only on this device */ } }
export const linked = (count: number, slot: Slot, name: string) => `ربطنا ${arabicCount(count, { one: 'شخصًا واحدًا', two: 'شخصين', few: 'أشخاص', many: 'شخصًا' })} ${slot === 'father' ? 'بأبيهم' : 'بأمهم'} ${shortName(name)}.`

export function reason({ slot, why, children }: Solution) {
  const many = children.length > 1
  const said: Record<string, string> = {
    name: many ? 'أسماؤهم تكتمل باسمه' : 'الاسم يكتمل باسمه',
    sibling: slot === 'father' ? (many ? 'إخوتهم مسجلون أبناءً له' : 'له إخوة مسجلون أبناءً له') : (many ? 'إخوتهم مسجلون أبناءً لها' : 'له إخوة مسجلون أبناءً لها'),
    brothers: 'بقية أبناء الأب مسجلون أبناءً لها',
    spouse: slot === 'father' ? 'زوج الأم المسجل' : 'زوجة الأب المسجلة',
  }
  return why.map((item) => said[item]).filter(Boolean).join('، و')
}
export const strength = (score: number) => score >= 40 ? { word: 'قوي', tone: 'is-strong' } : score >= 25 ? { word: 'مرجّح', tone: 'is-likely' } : { word: 'محتمل', tone: 'is-maybe' }

export function openPerson(id: string) {
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = `/person/${id}`
  window.location.assign(url.toString())
}

export function Face({ person, small }: { person: Person; small?: boolean }) {
  const name = small ? 'fix-face is-small' : 'fix-face'
  return person.photo ? <span className={name}><img src={person.photo} alt="" loading="lazy" referrerPolicy="no-referrer" /></span> : <Portrait className={name} gender={person.gender} name={person.name} />
}
export function Who({ person, note, children }: { person: Person; note: string; children?: ReactNode }) {
  return <button className="fix-who" type="button" onClick={() => openPerson(person.id)}><Face person={person} /><span><strong>{person.name}</strong><small>{note}</small></span>{children}</button>
}
export function Pick({ people, chosen, onChange }: { people: Person[]; chosen: Set<string>; onChange: (next: Set<string>) => void }) {
  return <div className="fix-pick">{people.map((person) => <label key={person.id}><input type="checkbox" checked={chosen.has(person.id)} onChange={() => { const next = new Set(chosen); if (!next.delete(person.id)) next.add(person.id); onChange(next) }} /><i aria-hidden="true" /><span>{person.name}</span></label>)}</div>
}

/** One relation at a time, so a refused one does not lose the others. Returns who was linked. */
export async function link(children: string[], parent: string, slot: Slot) {
  const done: string[] = []
  for (const child of children) {
    const { error } = await supabase!.rpc('link_person_in_context', { p_anchor_person_id: child, p_existing_person_id: parent, p_relation_slot: slot })
    if (error) console.error('parent not linked', child, error)
    else done.push(child)
  }
  return done
}

export type Act = { onDone: (keys: string[], words: string) => void; onSkip: (keys: string[]) => void; onFail: (words: string) => void }

export function SolutionCard({ item, onDone, onSkip, onFail }: Act & { item: Solution }) {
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

export function useAdmin() {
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

/** What the review pages share: the bar, the tab that opens them, and closing with the phone's back button. */
export function FixScreen({ title, name, closeClass, open, onClose, notice, onNotice, children }: { title: string; name: string; closeClass: string; open: boolean; onClose: () => void; notice: Notice | null; onNotice: (notice: null) => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('popstate', onClose)
    return () => { document.body.style.overflow = overflow; window.removeEventListener('popstate', onClose) }
  // `onClose` only sets state.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  if (!open) return null
  // The sections menu leaves its own address first; closed before that, it would open this again.
  return createPortal(<section className={`fix-screen ${name}`} role="dialog" aria-modal="true" aria-label={title}>
    <header className="fix-head"><button type="button" className={closeClass} onClick={() => window.setTimeout(onClose, 40)} aria-label="رجوع"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></button><strong>{title}</strong></header>
    <div className="fix-body">{children}</div>
    {notice && <div className={`fix-notice${notice.bad ? ' is-bad' : ''}`} role="status"><span>{notice.words}</span><button type="button" onClick={() => onNotice(null)} aria-label="إغلاق">×</button></div>}
  </section>, document.body)
}
export type Notice = { words: string; bad: boolean }
export function useAdminTabs(admin: boolean) {
  const [tabs, setTabs] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (!admin) { setTabs(null); return }
    const locate = () => setTabs(document.querySelector<HTMLElement>('.admin-console-tabs'))
    locate()
    const observer = new MutationObserver(locate)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [admin])
  return tabs
}
