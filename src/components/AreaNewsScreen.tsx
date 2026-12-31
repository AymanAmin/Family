import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { AREA_PHOTOS_MAX, loadAreaNews, sendAreaNews } from '../lib/areaNews'
import { closeOverlay, dropOverlay } from '../lib/overlayPage'
import { supabase } from '../lib/supabase'
import { publishesDirectly } from '../lib/roles'
import { AREA_PARAM, NewsTabs } from './AreaNewsHost'
import { HeritageIcon } from './Heritage'
import { MemoryPhotoPicker } from './MemoryPhotos'
import NewsStory, { type Story } from './NewsStory'

const DRAFT = 'sila:area-draft'
const today = () => { const now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }
type Draft = { title: string; text: string; place: string }
function readDraft(): Draft {
  try { return { title: '', text: '', place: '', ...(JSON.parse(localStorage.getItem(DRAFT) ?? '{}') as Partial<Draft>) } } catch { return { title: '', text: '', place: '' } }
}

function Compose({ isAdmin, onClose, onSent }: { isAdmin: boolean; onClose: () => void; onSent: () => void }) {
  const [draft, setDraft] = useState(readDraft)
  const [date, setDate] = useState(today)
  const [photos, setPhotos] = useState<Blob[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const sheet = useRef<HTMLElement>(null)
  const change = (next: Partial<Draft>) => { setDraft((current) => ({ ...current, ...next })); setError('') }

  useEffect(() => { try { if (!sent && (draft.title || draft.text || draft.place)) localStorage.setItem(DRAFT, JSON.stringify(draft)); else localStorage.removeItem(DRAFT) } catch { /* only a convenience */ } }, [draft, sent])
  useEffect(() => {
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    sheet.current?.focus()
    return () => { document.body.style.overflow = overflow }
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (draft.title.trim().length < 3) { setError('اكتب عنوان الخبر.'); return }
    if (!draft.text.trim()) { setError('اكتب نص الخبر أو الصقه.'); return }
    setBusy(true)
    setError('')
    try { await sendAreaNews({ title: draft.title.trim(), text: draft.text.trim(), place: draft.place.trim(), date, photos }); setSent(true); onSent() } catch (failure) {
      console.error('area news not saved', failure)
      setError('تعذر الإرسال. النص محفوظ هنا، تأكد من الاتصال وحاول مرة أخرى.')
    }
    setBusy(false)
  }

  return createPortal(<div className="record-edit-overlay" role="presentation">
    <section ref={sheet} tabIndex={-1} className="record-edit-sheet quick-news" role="dialog" aria-modal="true" aria-label="خبر عام">
      <div className="record-edit-heading"><div><h2>{sent ? (isAdmin ? 'نُشر الخبر' : 'وصل خبرك') : 'خبر عام'}</h2></div><button type="button" disabled={busy} onClick={onClose} aria-label="إغلاق">×</button></div>
      {sent ? <div className="quick-news-sent" role="status"><HeritageIcon name="area" /><strong>{draft.title}</strong><p>{isAdmin ? 'يراه الناس الآن في الأخبار العامة.' : 'تراجعه الإدارة، ثم يظهر في الأخبار العامة.'}</p><button className="primary" type="button" onClick={onClose}>تم</button></div>
        : <form className="record-edit-form" onSubmit={submit}>
          <label><span>عنوان الخبر *</span><input value={draft.title} maxLength={200} autoComplete="off" onChange={(event) => change({ title: event.target.value })} placeholder="مثال: افتتاح مركز صحي" /></label>
          <label className="area-text"><span>نص الخبر *</span><textarea rows={9} value={draft.text} maxLength={12000} onChange={(event) => change({ text: event.target.value })} placeholder="اكتب الخبر أو الصقه كاملًا" /></label>
          <MemoryPhotoPicker value={photos} max={AREA_PHOTOS_MAX} onChange={(next) => { setPhotos(next); setError('') }} />
          <label><span>التاريخ</span><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
          <label><span>المكان (اختياري)</span><input value={draft.place} maxLength={160} autoComplete="off" onChange={(event) => change({ place: event.target.value })} /></label>
          {error && <div className="context-sheet-error" role="alert">{error}</div>}
          <button className="primary context-sheet-submit" type="submit" disabled={busy}>{busy ? 'جارٍ الإرسال…' : isAdmin ? 'انشر الخبر' : 'أرسل للمراجعة'}</button>
        </form>}
    </section>
  </div>, document.body)
}

export default function AreaNewsScreen({ startWriting }: { startWriting: boolean }) {
  const [rows, setRows] = useState<Story[] | null>(null)
  const [more, setMore] = useState(false)
  const [failed, setFailed] = useState(false)
  const [writing, setWriting] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [askLogin, setAskLogin] = useState(false)

  const load = useCallback(async (offset: number) => {
    setFailed(false)
    try {
      const page = await loadAreaNews(offset)
      setRows((current) => offset ? [...(current ?? []), ...page.rows.filter((row) => !current?.some((item) => item.id === row.id))] : page.rows)
      setMore(page.more)
    } catch (error) { console.error('area news not loaded', error); setFailed(true) }
  }, [])
  useEffect(() => { void load(0) }, [load])

  const add = useCallback(async () => {
    const { data } = await supabase!.auth.getSession()
    const userId = data.session?.user.id
    if (!userId) { setAskLogin(true); return }
    const { data: profile } = await supabase!.from('profiles').select('role').eq('id', userId).maybeSingle()
    setIsAdmin(publishesDirectly((profile as { role?: string } | null)?.role))
    setWriting(true)
  }, [])
  useEffect(() => { if (startWriting) void add() }, [add, startWriting])

  function familiesNews() {
    if (window.location.hash.startsWith('#/news')) { closeOverlay(AREA_PARAM); return }
    dropOverlay(AREA_PARAM)
    window.location.hash = '/news'
  }
  function signIn() {
    dropOverlay(AREA_PARAM)
    ;[...document.querySelectorAll<HTMLButtonElement>('.mobile-bottom-nav button, .desktop-nav button')].find((button) => button.textContent?.includes('الرئيسية'))?.click()
    window.setTimeout(() => document.getElementById('auth-panel')?.scrollIntoView({ behavior: 'smooth' }), 400)
  }

  return <section className="area-screen" aria-label="الأخبار العامة">
    <header className="help-head"><HeritageIcon name="area" /><h1>الأخبار العامة</h1><button type="button" onClick={() => closeOverlay(AREA_PARAM)}>رجوع</button></header>
    <NewsTabs current="area" onFamilies={familiesNews} />
    <button className="gazette-add" type="button" onClick={() => void add()}><HeritageIcon name="area" />أضف خبرًا عامًا</button>
    {askLogin && <div className="family-card"><h2>سجّل الدخول لتضيف خبرًا</h2><button className="primary" type="button" onClick={signIn}>الدخول أو حساب جديد</button></div>}
    {failed && !rows ? <div className="empty-state"><strong>تعذر تحميل الأخبار</strong><button type="button" onClick={() => void load(0)}>حاول مرة أخرى</button></div>
      : !rows ? <div className="news-skeleton-grid" aria-label="جارٍ التحميل"><div className="news-card-skeleton" /><div className="news-card-skeleton" /></div>
        : rows.length ? <><div className="gazette-columns">{rows.map((row, index) => <NewsStory key={row.id} variant={index ? 'story' : 'lead'} story={row} />)}</div>{more && <button className="gazette-more" type="button" onClick={() => void load(rows.length)}>أخبار أقدم</button>}</>
          : <div className="empty-state"><strong>لا أخبار عامة بعد</strong><span>هنا أخبار المستشفى والمدارس والخدمات والمناسبات العامة.</span></div>}
    {writing && <Compose isAdmin={isAdmin} onClose={() => setWriting(false)} onSent={() => void load(0)} />}
  </section>
}
