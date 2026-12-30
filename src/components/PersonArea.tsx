import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'

type Area = { area: string | null; people_count: number; can_edit: boolean }
const people = (count: number) => count === 1 ? 'شخصًا واحدًا' : count === 2 ? 'شخصين' : count <= 10 ? `${count} أشخاص` : count % 100 >= 3 && count % 100 <= 10 ? `${count} أشخاص` : `${count} شخصًا`

function Sheet({ personId, personName, current, onClose, onSaved }: { personId: string; personName: string; current: Area; onClose: () => void; onSaved: () => void }) {
  const [area, setArea] = useState(current.area ?? '')
  const [known, setKnown] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sheet = useRef<HTMLElement>(null)
  useEffect(() => {
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    sheet.current?.focus()
    void supabase!.rpc('list_areas_v1').then(({ data }) => setKnown(((data ?? []) as { area: string }[]).map((row) => row.area)))
    return () => { document.body.style.overflow = overflow }
  }, [])

  async function save(value: string | null) {
    if (busy) return
    if (value !== null && value.trim().length < 2) { setError('اكتب اسم المنطقة.'); return }
    setBusy(true)
    setError('')
    const { error: failure } = await supabase!.rpc('set_person_area_v1', { p_person_id: personId, p_area: value })
    if (!failure) { onSaved(); return }
    console.error('area not saved', failure)
    setBusy(false)
    setError(failure.message.includes('SET_BY_ADMIN') ? 'حددت الإدارة منطقة أهلك. راسلها إن كانت تحتاج تعديلًا.' : 'تعذر الحفظ. تأكد من الاتصال وحاول مرة أخرى.')
  }

  return createPortal(<div className="record-edit-overlay" role="presentation">
    <section ref={sheet} tabIndex={-1} className="record-edit-sheet quick-news area-sheet" role="dialog" aria-modal="true" aria-label="المنطقة">
      <div className="record-edit-heading"><div><h2>المنطقة</h2></div><button type="button" disabled={busy} onClick={onClose} aria-label="إغلاق">×</button></div>
      <form className="record-edit-form" onSubmit={(event: FormEvent) => { event.preventDefault(); void save(area.trim()) }}>
        <label><span>اسم المنطقة</span><input value={area} maxLength={60} autoComplete="off" placeholder="مثال: دفوي" onChange={(event) => { setArea(event.target.value); setError('') }} /></label>
        {known.length > 0 && <div className="area-known" aria-label="مناطق مسجلة">{known.map((name) => <button key={name} type="button" aria-pressed={area.trim() === name} onClick={() => { setArea(name); setError('') }}>{name}</button>)}</div>}
        <p className="area-reach">{current.people_count > 1 ? <>تُطبَّق على <b>{people(current.people_count)}</b>: {personName} وكل أهله من جهة الأب، من الجد الأعلى إلى الأحفاد. أولاد البنات يتبعون آباءهم.</> : <>تُطبَّق على {personName}، ثم على كل من يُضاف من أهله من جهة الأب.</>}</p>
        {error && <div className="context-sheet-error" role="alert">{error}</div>}
        <button className="primary context-sheet-submit" type="submit" disabled={busy || !area.trim() || area.trim() === current.area}>{busy ? 'جارٍ الحفظ…' : 'احفظ للجميع'}</button>
        {current.area && <button className="area-clear" type="button" disabled={busy} onClick={() => void save(null)}>أزل المنطقة عن الجميع</button>}
      </form>
    </section>
  </div>, document.body)
}

export default function PersonArea({ personId, personName, sessionUserId }: { personId: string; personName: string; sessionUserId?: string }) {
  const [area, setArea] = useState<Area | null>(null)
  const [open, setOpen] = useState(false)
  const load = useCallback(async () => {
    const { data, error } = await supabase!.rpc('get_person_area_v1', { p_person_id: personId })
    if (error) { console.error('area not loaded', error); return null }
    return ((data ?? []) as Area[])[0] ?? null
  }, [personId])
  useEffect(() => {
    let current = true
    void load().then((found) => { if (current) setArea(found) })
    return () => { current = false }
  }, [load, sessionUserId])
  if (!area || (!area.area && !area.can_edit)) return null
  return <>
    <div className="person-area">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21z" /><circle cx="12" cy="9.500" r="2.400" /></svg>
      <div><span>المنطقة</span><strong>{area.area ?? 'غير محددة'}</strong></div>
      {area.can_edit && <button type="button" onClick={() => setOpen(true)}>{area.area ? 'تعديل' : 'حدّدها'}</button>}
    </div>
    {open && <Sheet personId={personId} personName={personName} current={area} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); void load().then(setArea) }} />}
  </>
}
