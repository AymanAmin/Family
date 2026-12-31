import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { shortName } from '../lib/arabicText'
import { publishesDirectly } from '../lib/roles'
import { loadMemories, sendMemory, type Memory, type Recording } from '../lib/memories'
import { closeOverlay, dropOverlay } from '../lib/overlayPage'
import { supabase } from '../lib/supabase'
import { HeritageIcon } from './Heritage'
import { RecordingPlayer } from './MemoryRecording'
import MemoryPhotos, { MemoryPhotoPicker } from './MemoryPhotos'
import ReportButton from './ReportButton'
import PeoplePicker, { type PersonOption } from './PeoplePicker'
import Reaction from './Reaction'

const PARAM = 'memories'
const LONGEST = 180
const DRAFT = 'sila:memory-draft'
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

function openPerson(id: string) {
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = `/person/${id}`
  window.location.assign(url.toString())
}

/** Records up to three minutes with the phone's own microphone. */
function Recorder({ value, onChange }: { value: Recording | null; onChange: (recording: Recording | null) => void }) {
  const [seconds, setSeconds] = useState(0)
  const [state, setState] = useState<'idle' | 'asking' | 'recording'>('idle')
  const [message, setMessage] = useState('')
  const [url, setUrl] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const discard = useRef(false)

  useEffect(() => {
    if (!value) { setUrl(''); return }
    const made = URL.createObjectURL(value.blob)
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [value])
  useEffect(() => {
    if (state !== 'recording') return
    const timer = window.setInterval(() => setSeconds((count) => count + 1), 1000)
    return () => window.clearInterval(timer)
  }, [state])
  useEffect(() => { if (seconds >= LONGEST) stop() }, [seconds])
  useEffect(() => {
    discard.current = false
    return () => { discard.current = true; if (recorder.current?.state === 'recording') recorder.current.stop(); stream.current?.getTracks().forEach((track) => track.stop()) }
  }, [])

  function stop() { if (recorder.current?.state === 'recording') recorder.current.stop() }
  async function start() {
    setMessage('')
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setMessage('هذا المتصفح لا يدعم التسجيل. اكتب الحكاية بدلًا من ذلك.'); return }
    setState('asking')
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      const kind = (['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'] as const).find((type) => MediaRecorder.isTypeSupported(type))
      const made = new MediaRecorder(stream.current, { ...(kind ? { mimeType: kind } : {}), audioBitsPerSecond: 32000 })
      const parts: Blob[] = []
      made.ondataavailable = (event) => { if (event.data.size) parts.push(event.data) }
      made.onstop = () => {
        stream.current?.getTracks().forEach((track) => track.stop())
        if (discard.current) return
        setState('idle')
        // Storage accepts the plain type only, without the codec.
        const type = (made.mimeType || 'audio/webm').split(';')[0]
        const blob = new Blob(parts, { type })
        if (blob.size > 2 * 1024 * 1024) { setMessage('التسجيل أكبر من المسموح. سجّل مقطعًا أقصر.'); return }
        if (blob.size) onChange({ blob, extension: type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm' })
      }
      recorder.current = made
      made.start(1000)
      setSeconds(0)
      setState('recording')
    } catch (error) {
      console.error('microphone', error)
      setState('idle')
      setMessage('لم نستطع فتح الميكروفون. اسمح به من إعدادات المتصفح، أو اكتب الحكاية.')
    }
  }

  return <div className="memory-recorder">
    {value && url ? <><audio className="memory-audio" src={url} controls /><button type="button" onClick={() => onChange(null)}>احذف التسجيل</button></>
      : state === 'recording' ? <button className="is-recording" type="button" onClick={stop}><i aria-hidden="true" />أوقف التسجيل <b>{clock(seconds)}</b></button>
        : <button type="button" disabled={state === 'asking'} onClick={() => void start()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3.500 3.500 0 0 0 3.500-3.500v-5a3.500 3.500 0 0 0-7 0v5A3.500 3.500 0 0 0 12 15zM5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3" /></svg>{state === 'asking' ? 'اسمح بالميكروفون…' : 'سجّل بصوتك'}</button>}
    {message ? <p role="alert">{message}</p> : !value && state === 'idle' && <p>حتى 3 دقائق.</p>}
  </div>
}

function Compose({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const [text, setText] = useState(() => { try { return localStorage.getItem(DRAFT) ?? '' } catch { return '' } })
  const [recording, setRecording] = useState<Recording | null>(null)
  const [photos, setPhotos] = useState<Blob[]>([])
  const [person, setPerson] = useState<PersonOption | null>(null)
  const [ownTitle, setOwnTitle] = useState<string | null>(null)
  const [place, setPlace] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [published, setPublished] = useState(false)
  const sheet = useRef<HTMLElement>(null)
  const title = ownTitle ?? (person ? `ذكرى عن ${shortName(person.full_name)}` : '')

  useEffect(() => { try { if (text) localStorage.setItem(DRAFT, text); else localStorage.removeItem(DRAFT) } catch { /* only a convenience */ } }, [text])
  useEffect(() => {
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    sheet.current?.focus()
    return () => { document.body.style.overflow = overflow }
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!text.trim() && !recording && !photos.length) { setError('اكتب الحكاية أو سجّلها بصوتك أو أضف صورة.'); return }
    if (title.trim().length < 3) { setError('اكتب عنوانًا قصيرًا.'); return }
    setBusy(true)
    setError('')
    try {
      await sendMemory({ title: title.trim(), text: text.trim(), personId: person?.id ?? null, place: place.trim(), recording, photos })
      setText('')
      const { data: { session } } = await supabase!.auth.getSession()
      const { data: profile } = await supabase!.from('profiles').select('role').eq('id', session?.user.id ?? '').maybeSingle()
      setPublished(publishesDirectly((profile as { role?: string } | null)?.role))
      setSent(true)
      onSent()
    } catch (failure) { console.error('memory not saved', failure); setError('تعذر الإرسال. حكايتك المكتوبة محفوظة هنا، تأكد من الاتصال وحاول مرة أخرى.') }
    setBusy(false)
  }

  return createPortal(<div className="record-edit-overlay" role="presentation">
    <section ref={sheet} tabIndex={-1} className="record-edit-sheet quick-news" role="dialog" aria-modal="true" aria-label="أضف ذكرى">
      <div className="record-edit-heading"><div><h2>{sent ? 'وصلت ذكراك' : 'أضف ذكرى'}</h2></div><button type="button" disabled={busy} onClick={onClose} aria-label="إغلاق">×</button></div>
      {sent ? <div className="quick-news-sent" role="status"><HeritageIcon name="thanks" /><strong>{title}</strong><p>{published ? 'يراها الناس الآن في ذكريات البلد.' : 'تظهر في ذكريات البلد بعد اعتماد الإدارة.'}</p><button className="primary" type="button" onClick={onClose}>تم</button></div>
        : <form className="record-edit-form" onSubmit={submit}>
          <label><span>احكِ الحكاية</span><textarea rows={5} value={text} onChange={(event) => { setText(event.target.value); setError('') }} maxLength={6000} placeholder="ماذا تذكر؟ من كان هناك؟" /></label>
          <Recorder value={recording} onChange={(next) => { setRecording(next); setError('') }} />
          <MemoryPhotoPicker value={photos} onChange={(next) => { setPhotos(next); setError('') }} />
          <PeoplePicker label="عن من؟ (اختياري)" value={person?.id ?? ''} onChange={(_, chosen) => setPerson(chosen ?? null)} />
          <label><span>العنوان *</span><input value={title} onChange={(event) => { setOwnTitle(event.target.value); setError('') }} maxLength={160} autoComplete="off" placeholder="مثال: أيام الساقية" /></label>
          <label><span>المكان (اختياري)</span><input value={place} onChange={(event) => setPlace(event.target.value)} maxLength={120} autoComplete="off" /></label>
          {error && <div className="context-sheet-error" role="alert">{error}</div>}
          <button className="primary context-sheet-submit" type="submit" disabled={busy}>{busy ? 'جارٍ الإرسال…' : 'أرسل الذكرى'}</button>
        </form>}
    </section>
  </div>, document.body)
}

function MemoryCard({ memory }: { memory: Memory }) {
  const [open, setOpen] = useState(false)
  const long = (memory.text?.length ?? 0) > 260
  return <article className="memory-card">
    <h2>{memory.title}</h2>
    <MemoryPhotos paths={memory.photos} title={memory.title} />
    {memory.audio && <RecordingPlayer path={memory.audio} />}
    {memory.text && <p className={long && !open ? 'is-short' : ''}>{memory.text}</p>}
    {long && !open && <button className="memory-more" type="button" onClick={() => setOpen(true)}>اقرأ الباقي</button>}
    {(memory.people.length > 0 || memory.place) && <div className="memory-about">{memory.people.map((person) => <button key={person.id} type="button" onClick={() => openPerson(person.id)}>{person.name}</button>)}{memory.place && <span>{memory.place}</span>}</div>}
    <Reaction eventId={memory.id} type="memory" />
    <ReportButton kind="event" id={memory.id} title={memory.title} />
  </article>
}

export default function MemoriesScreen() {
  const [rows, setRows] = useState<Memory[] | null>(null)
  const [more, setMore] = useState(false)
  const [failed, setFailed] = useState(false)
  const [writing, setWriting] = useState(false)
  const [askLogin, setAskLogin] = useState(false)

  const load = useCallback(async (offset: number) => {
    setFailed(false)
    try {
      const page = await loadMemories(offset)
      setRows((current) => offset ? [...(current ?? []), ...page.rows.filter((row) => !current?.some((item) => item.id === row.id))] : page.rows)
      setMore(page.more)
    } catch (error) { console.error('memories not loaded', error); setFailed(true) }
  }, [])
  useEffect(() => { void load(0) }, [load])

  async function add() {
    const { data } = await supabase!.auth.getSession()
    if (data.session) setWriting(true)
    else setAskLogin(true)
  }
  function signIn() {
    dropOverlay(PARAM)
    ;[...document.querySelectorAll<HTMLButtonElement>('.mobile-bottom-nav button, .desktop-nav button')].find((button) => button.textContent?.includes('الرئيسية'))?.click()
    window.setTimeout(() => document.getElementById('auth-panel')?.scrollIntoView({ behavior: 'smooth' }), 400)
  }

  return <section className="memories-screen" aria-label="ذكريات البلد">
    <header className="help-head"><HeritageIcon name="thanks" /><h1>ذكريات البلد</h1><button type="button" onClick={() => closeOverlay(PARAM)}>رجوع</button></header>
    <p className="memories-intro">اسأل والدك أو جدتك عن أيام زمان، واكتب حكايتهم أو سجّلها بأصواتهم.</p>
    <button className="gazette-add" type="button" onClick={() => void add()}>أضف ذكرى</button>
    {askLogin && <div className="family-card"><h2>سجّل الدخول لتضيف ذكرى</h2><button className="primary" type="button" onClick={signIn}>الدخول أو حساب جديد</button></div>}
    {failed && !rows ? <div className="empty-state"><strong>تعذر تحميل الذكريات</strong><button type="button" onClick={() => void load(0)}>حاول مرة أخرى</button></div>
      : !rows ? <div className="directory-person-list arch-skeleton" aria-label="جارٍ التحميل"><span /><span /></div>
        : rows.length ? <>{rows.map((row) => <MemoryCard key={row.id} memory={row} />)}{more && <button className="gazette-more" type="button" onClick={() => void load(rows.length)}>المزيد</button>}</>
          : <div className="empty-state"><strong>لا ذكريات بعد</strong><span>كن أول من يحفظ حكاية من البلد.</span></div>}
    {writing && <Compose onClose={() => setWriting(false)} onSent={() => void load(0)} />}
  </section>
}
