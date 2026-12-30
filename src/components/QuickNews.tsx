import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import type { HeritageIconName } from '../lib/heritage'
import { supabase } from '../lib/supabase'
import { openAreaNews } from './AreaNewsHost'
import { HeritageIcon } from './Heritage'
import PeoplePicker, { type PersonOption } from './PeoplePicker'

type Kind = 'wedding' | 'birth' | 'naming' | 'graduation' | 'death' | 'general'
type Props = { isAdmin: boolean; onClose: () => void; onSaved: () => void; onFullForm: () => void }

const kinds: { id: Kind; label: string; icon: HeritageIconName }[] = [
  { id: 'wedding', label: 'زواج', icon: 'wedding' }, { id: 'birth', label: 'مولود', icon: 'birth' }, { id: 'naming', label: 'سماية', icon: 'birth' },
  { id: 'graduation', label: 'نجاح', icon: 'graduation' }, { id: 'death', label: 'عزاء', icon: 'death' }, { id: 'general', label: 'أخرى', icon: 'news' },
]
// A newborn is rarely in the register yet, so births ask for a parent instead.
const personLabel: Record<Kind, string> = { wedding: 'العريس', birth: 'والد المولود أو والدته', naming: 'والد المولود أو والدته', graduation: 'صاحب النجاح', death: 'المتوفى', general: 'شخص له صلة بالخبر' }
const role: Record<Kind, string> = { wedding: 'spouse_1', birth: 'mentioned', naming: 'mentioned', graduation: 'graduate', death: 'deceased', general: 'mentioned' }

const threeNames = (name: string) => name.trim().split(/\s+/).slice(0, 3).join(' ')
// "لـ" joins the name, and swallows the alef of a leading "ال".
const forName = (name: string) => /^ال/u.test(name) ? `لل${name.slice(2)}` : `ل${name}`

function suggestTitle(kind: Kind, first: PersonOption | null, second: PersonOption | null, baby: string) {
  const name = first ? threeNames(first.full_name) : ''
  if (kind === 'wedding') return name && second ? `زواج ${name} و${threeNames(second.full_name)}` : name ? `زواج ${name}` : ''
  if (kind === 'birth') return name ? `مولود جديد ${forName(name)}` : ''
  if (kind === 'naming') return name ? (baby.trim() ? `سماية ${baby.trim()} في بيت ${name}` : `سماية في بيت ${name}`) : ''
  if (kind === 'graduation') return name ? `تهنئة ${forName(name)} بالنجاح` : ''
  if (kind === 'death') return first ? `وفاة ${first.full_name}` : ''
  return ''
}
const today = () => { const now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }

/** A news item in three choices: what happened, to whom, and when. The headline writes itself. */
export default function QuickNews({ isAdmin, onClose, onSaved, onFullForm }: Props) {
  const [kind, setKind] = useState<Kind | null>(null)
  const [first, setFirst] = useState<PersonOption | null>(null)
  const [second, setSecond] = useState<PersonOption | null>(null)
  const [baby, setBaby] = useState('')
  const [ownTitle, setOwnTitle] = useState<string | null>(null)
  const [date, setDate] = useState(today)
  const [place, setPlace] = useState('')
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const sheet = useRef<HTMLElement>(null)
  const title = ownTitle ?? (kind ? suggestTitle(kind, first, second, baby) : '')

  useEffect(() => {
    const overflow = document.body.style.overflow
    const opener = document.activeElement
    document.body.style.overflow = 'hidden'
    sheet.current?.focus()
    return () => { document.body.style.overflow = overflow; if (opener instanceof HTMLElement) opener.focus({ preventScroll: true }) }
  }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  function choose(next: Kind) {
    // The groom's field takes men only; a woman already picked moves to the bride's.
    const bride = next === 'wedding' && first?.gender === 'female'
    setKind(next)
    setSecond(bride ? first : null)
    if (bride) setFirst(null)
    setError('')
  }
  function again() { setKind(null); setFirst(null); setSecond(null); setBaby(''); setOwnTitle(null); setDate(today()); setPlace(''); setDetails(''); setSent(false) }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !kind || busy) return
    if (title.trim().length < 3) { setError(kind === 'general' ? 'اكتب عنوان الخبر.' : 'اختر الشخص، أو اكتب عنوان الخبر بنفسك.'); return }
    setBusy(true)
    setError('')
    const people = [first && { person_id: first.id, role: role[kind] }, kind === 'wedding' && second && { person_id: second.id, role: 'spouse_2' }].filter(Boolean)
    const { error: failure } = await supabase.rpc('create_event_with_people', {
      p_event_type: kind, p_title: title.trim(), p_family_id: null, p_event_date: date || null,
      p_location_name: place.trim() || null, p_description: details.trim() || null, p_participants: people,
    })
    setBusy(false)
    if (failure) { console.error('news not saved', failure); setError('تعذر حفظ الخبر. تأكد من الاتصال وحاول مرة أخرى.'); return }
    setSent(true)
    onSaved()
  }

  return createPortal(<div className="record-edit-overlay quick-news-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy && (!kind || sent)) onClose() }}>
    <section ref={sheet} tabIndex={-1} className="record-edit-sheet quick-news" role="dialog" aria-modal="true" aria-label="أضف خبرًا">
      <div className="record-edit-heading"><div><h2>{sent ? (isAdmin ? 'نُشر الخبر' : 'وصل خبرك') : 'أضف خبرًا'}</h2></div><button type="button" disabled={busy} onClick={onClose} aria-label="إغلاق">×</button></div>
      {sent ? <div className="quick-news-sent" role="status">
        <HeritageIcon name={kinds.find((item) => item.id === kind)?.icon ?? 'news'} /><strong>{title}</strong>
        <p>{isAdmin ? 'يراه الناس الآن في أخبار البلد.' : 'تراجعه الإدارة، ثم يظهر في أخبار البلد. تابعه من «حسابي» ثم «طلباتي».'}</p>
        <button className="primary" type="button" onClick={onClose}>تم</button><button type="button" onClick={again}>أضف خبرًا آخر</button>
      </div> : <form className="record-edit-form" onSubmit={submit}>
        <div className={`quick-kinds${kind ? ' is-set' : ''}`} role="group" aria-label="ما نوع الخبر؟">{kinds.map((item) => <button key={item.id} type="button" aria-pressed={kind === item.id} onClick={() => choose(item.id)}><HeritageIcon name={item.icon} />{item.label}</button>)}</div>
        {!kind ? <><p className="quick-news-hint">اختر نوع المناسبة لتبدأ.</p><button className="quick-area" type="button" onClick={() => { onClose(); openAreaNews(true) }}><HeritageIcon name="area" /><span><b>خبر عام؟</b><small>مستشفى، مدرسة، خدمات، احتفال</small></span></button></> : <>
          <PeoplePicker key={kind === 'wedding' ? 'groom' : 'person'} label={personLabel[kind]} genderFilter={kind === 'wedding' ? 'male' : undefined} value={first?.id ?? ''} excludeId={second?.id} onChange={(_, person) => { setFirst(person ?? null); setError('') }} />
          {kind === 'wedding' && <PeoplePicker label="العروس (اختياري)" genderFilter="female" value={second?.id ?? ''} excludeId={first?.id} onChange={(_, person) => setSecond(person ?? null)} />}
          {kind === 'naming' && <label><span>اسم المولود</span><input value={baby} onChange={(event) => setBaby(event.target.value)} autoComplete="off" /></label>}
          <label><span>عنوان الخبر *</span><input value={title} onChange={(event) => { setOwnTitle(event.target.value); setError('') }} placeholder={kind === 'general' ? 'مثال: عودة من الحج' : 'يُكتب وحده بعد اختيار الشخص'} autoComplete="off" maxLength={160} /></label>
          {kind !== 'general' && !first && <p className="quick-news-hint">إن لم يكن الشخص في السجل فاكتب العنوان بنفسك.</p>}
          <label><span>التاريخ</span><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
          <details><summary>أضف المكان أو التفاصيل</summary>
            <label><span>المكان</span><input value={place} onChange={(event) => setPlace(event.target.value)} autoComplete="off" /></label>
            <label><span>التفاصيل</span><textarea rows={3} value={details} onChange={(event) => setDetails(event.target.value)} /></label>
          </details>
          {error && <div className="context-sheet-error" role="alert">{error}</div>}
          <button className="primary context-sheet-submit" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : isAdmin ? 'انشر الخبر الآن' : 'إرسال للمراجعة'}</button>
        </>}
        <button className="quick-news-full" type="button" onClick={onFullForm}>أو افتح نموذج المناسبة الكامل</button>
      </form>}
    </section>
  </div>, document.body)
}
