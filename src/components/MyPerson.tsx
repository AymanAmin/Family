import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { compressPersonPhoto, publishPersonPhoto, suggestPersonPhoto, type CompressedPersonPhoto } from '../lib/personPhotoUpload'
import { supabase } from '../lib/supabase'
import Face from './Face'
import PersonArea from './PersonArea'
import { notifyPersonPhotoUpdated } from './PersonPhotoEverywhere'

type Me = { id: string; full_name: string; gender: string | null; birth_year: number | null; description: string | null; photo_url: string | null }
type Waiting = { full_name?: string; gender?: string }
type Saved = { name: boolean; photo: boolean }

const problems: Record<string, string> = {
  'Invalid name': 'اكتب اسمك كاملًا.',
  'Invalid birth year': 'سنة الميلاد غير صحيحة.',
  'Description too long': 'النبذة طويلة. اختصرها قليلًا.',
  NOT_LINKED: 'حسابك لم يعد مرتبطًا بهذا الملف. راسل الإدارة.',
}
const digits = (value: string) => value.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/\D/g, '').slice(0, 4)

function Sheet({ me, waiting, isAdmin, publishes, onClose, onSaved }: { me: Me; waiting: Waiting | null; isAdmin: boolean; publishes: boolean; onClose: () => void; onSaved: (saved: Saved) => void }) {
  const [name, setName] = useState(waiting?.full_name ?? me.full_name)
  const [gender, setGender] = useState(waiting?.gender ?? me.gender ?? '')
  const [year, setYear] = useState(me.birth_year ? String(me.birth_year) : '')
  const [about, setAbout] = useState(me.description ?? '')
  const [photo, setPhoto] = useState<CompressedPersonPhoto | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sheet = useRef<HTMLElement>(null)

  useEffect(() => {
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    sheet.current?.focus()
    return () => { document.body.style.overflow = overflow }
  }, [])
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBusy(true)
    setError('')
    try {
      const ready = await compressPersonPhoto(file)
      setPhoto(ready)
      setPreview(URL.createObjectURL(ready.blob))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'تعذر قراءة الصورة.')
    }
    setBusy(false)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const born = year ? Number(year) : null
    if (name.trim().length < 3) { setError(problems['Invalid name']); return }
    if (born !== null && (born < 1900 || born > new Date().getFullYear())) { setError(problems['Invalid birth year']); return }
    setBusy(true)
    setError('')
    const { data, error: failure } = await supabase!.rpc('update_my_person_v1', { p_full_name: name.trim(), p_gender: gender, p_birth_year: born, p_description: about.trim() })
    if (failure) {
      console.error('own record not saved', failure)
      setBusy(false)
      setError(Object.entries(problems).find(([code]) => failure.message.includes(code))?.[1] ?? 'تعذر الحفظ. تأكد من الاتصال وحاول مرة أخرى.')
      return
    }
    if (photo) {
      try {
        if (isAdmin) notifyPersonPhotoUpdated(name.trim(), await publishPersonPhoto(me.id, photo.blob))
        else await suggestPersonPhoto(me.id, photo.blob)
      } catch (photoFailure) {
        console.error('own photo not sent', photoFailure)
        setBusy(false)
        setError('حُفظت بياناتك، لكن الصورة لم تُرسل. حاول مرة أخرى.')
        return
      }
    }
    onSaved({ name: Boolean((data as { pending?: boolean } | null)?.pending), photo: Boolean(photo) && !isAdmin })
  }

  return createPortal(<div className="record-edit-overlay" role="presentation">
    <section ref={sheet} tabIndex={-1} className="record-edit-sheet quick-news my-person-sheet" role="dialog" aria-modal="true" aria-label="تعديل بياناتي">
      <div className="record-edit-heading"><div><h2>بياناتي</h2></div><button type="button" disabled={busy} onClick={onClose} aria-label="إغلاق">×</button></div>
      <form className="record-edit-form" onSubmit={(event) => void save(event)}>
        <label className="my-person-photo">
          <input type="file" accept="image/*" disabled={busy} onChange={(event) => void choose(event)} />
          <Face photo={preview ?? me.photo_url} gender={me.gender} name={me.full_name} />
          <strong>الصورة الشخصية</strong><b>{preview || me.photo_url ? 'تغيير' : 'إضافة'}</b>
        </label>
        <label><span>سنة الميلاد</span><input inputMode="numeric" autoComplete="off" placeholder="مثال: 1990" value={year} onChange={(event) => { setYear(digits(event.target.value)); setError('') }} /></label>
        <label><span>نبذة عنك</span><textarea rows={4} maxLength={1000} placeholder="عملك، دراستك، أين تسكن الآن" value={about} onChange={(event) => { setAbout(event.target.value); setError('') }} /></label>
        <label><span>الاسم الكامل</span><input maxLength={160} autoComplete="off" value={name} onChange={(event) => { setName(event.target.value); setError('') }} /></label>
        <fieldset className="my-person-gender"><legend>الجنس</legend>{([['male', 'ذكر'], ['female', 'أنثى']] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={gender === value} onClick={() => setGender(value)}>{label}</button>)}</fieldset>
        <p className="my-person-hint">{isAdmin ? 'تظهر هذه البيانات في ملفك لكل زوار المنصة.' : publishes ? 'تظهر هذه البيانات في ملفك لكل الزوار وتُحفظ مباشرة. الصورة وحدها تراجعها الإدارة أولًا.' : 'تظهر هذه البيانات في ملفك لكل الزوار. الاسم والجنس والصورة تراجعها الإدارة أولًا، والباقي يُحفظ مباشرة.'}</p>
        {error && <div className="context-sheet-error" role="alert">{error}</div>}
        <button className="primary context-sheet-submit" type="submit" disabled={busy}>{busy ? 'لحظة…' : 'احفظ'}</button>
      </form>
    </section>
  </div>, document.body)
}

/** The signed-in person's own record, shown and edited from the account page. */
export default function MyPerson({ personId, sessionUserId, isAdmin, publishes, onOpenPerson, onSaved }: { personId: string; sessionUserId: string; isAdmin: boolean; publishes: boolean; onOpenPerson: () => void; onSaved: () => void | Promise<void> }) {
  const [me, setMe] = useState<Me | null>(null)
  const [waiting, setWaiting] = useState<Waiting | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setFailed(false)
    const [person, request] = await Promise.all([
      supabase!.from('people').select('id,full_name,gender,birth_year,description,photo_url').eq('id', personId).maybeSingle(),
      supabase!.from('content_edit_requests').select('proposed_data').eq('entity_type', 'people').eq('record_id', personId).eq('requested_by', sessionUserId).eq('status', 'pending').maybeSingle(),
    ])
    if (person.error || !person.data) { console.error('own record not loaded', person.error); setFailed(true); return }
    setMe(person.data as Me)
    setWaiting((request.data?.proposed_data as Waiting | undefined) ?? null)
  }, [personId, sessionUserId])
  useEffect(() => { void load() }, [load])

  if (failed) return <div className="account-status-card"><p>تعذر تحميل بياناتك.</p><button className="secondary" type="button" onClick={() => void load()}>حاول مرة أخرى</button></div>
  if (!me) return <div className="lazy-panel-skeleton" aria-label="جارٍ تحميل بياناتك" />

  const wait = [waiting?.full_name && waiting.full_name !== me.full_name && 'الاسم', waiting?.gender && waiting.gender !== me.gender && 'الجنس'].filter(Boolean)
  const rows = [['الاسم', me.full_name], ['الجنس', me.gender === 'female' ? 'أنثى' : me.gender === 'male' ? 'ذكر' : ''], ['سنة الميلاد', me.birth_year ? String(me.birth_year) : ''], ['نبذة', me.description ?? '']]
  return <>
    <section className="my-person" aria-label="بياناتي">
      <header><h2>بياناتي</h2><span className="status approved">مرتبط</span></header>
      <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd className={value ? '' : 'is-empty'}>{value || 'لم تُضف بعد'}</dd></div>)}</dl>
      {wait.length > 0 && <p className="my-person-wait">تعديل {wait.join(' و')} بانتظار الإدارة{waiting?.full_name && waiting.full_name !== me.full_name ? <>: <b>{waiting.full_name}</b></> : ''}</p>}
      {notice && <p className="my-person-saved" role="status">{notice}</p>}
      <div className="my-person-actions"><button className="primary" type="button" onClick={() => { setNotice(''); setOpen(true) }}>عدّل بياناتي</button><button type="button" onClick={onOpenPerson}>ملفي وأهلي</button></div>
    </section>
    <PersonArea personId={me.id} personName={me.full_name} sessionUserId={sessionUserId} />
    {open && <Sheet me={me} waiting={waiting} isAdmin={isAdmin} publishes={publishes} onClose={() => setOpen(false)} onSaved={(saved) => {
      setOpen(false)
      setNotice(saved.photo ? 'حُفظت بياناتك. الصورة تظهر بعد موافقة الإدارة.' : saved.name ? 'حُفظت بياناتك، وأرسلنا الباقي للإدارة.' : 'حُفظت بياناتك.')
      void load()
      void onSaved()
    }} />}
  </>
}
