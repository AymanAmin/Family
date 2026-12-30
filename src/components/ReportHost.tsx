import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { onReport, REPORT_REASONS, sendReport, type ReportReason, type ReportTarget } from '../lib/reports'

function Sheet({ target, onClose }: { target: ReportTarget; onClose: () => void }) {
  const general = target.kind === 'general'
  const [reason, setReason] = useState<ReportReason | ''>(general ? 'question' : '')
  const [note, setNote] = useState('')
  const [contact, setContact] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle')
  const [error, setError] = useState('')
  const sheet = useRef<HTMLElement>(null)
  useEffect(() => {
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    sheet.current?.focus()
    return () => { document.body.style.overflow = overflow }
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!reason) { setError('اختر السبب.'); return }
    if (general && !note.trim()) { setError('اكتب رسالتك.'); return }
    setState('busy')
    setError('')
    try { await sendReport(target, reason, note.trim(), contact.trim()); setState('sent') } catch (failure) {
      console.error('report not sent', failure)
      setState('idle')
      setError(String((failure as { message?: string })?.message).includes('TOO_MANY') ? 'وصلت رسائل كثيرة اليوم. حاول غدًا.' : 'تعذر الإرسال. تأكد من الاتصال وحاول مرة أخرى.')
    }
  }

  const reasons = (Object.keys(REPORT_REASONS) as ReportReason[]).filter((key) => key !== 'question')
  return <div className="record-edit-overlay" role="presentation">
    <section ref={sheet} tabIndex={-1} className="record-edit-sheet quick-news report-sheet" role="dialog" aria-modal="true" aria-label={general ? 'راسل الإدارة' : 'إبلاغ الإدارة'}>
      <div className="record-edit-heading"><div><h2>{state === 'sent' ? 'وصلت رسالتك' : general ? 'راسل الإدارة' : 'أبلغ الإدارة'}</h2></div><button type="button" onClick={onClose} aria-label="إغلاق">×</button></div>
      {state === 'sent' ? <div className="quick-news-sent" role="status"><p>تراجعها الإدارة. وإن تركت رقمك أو بريدك فقد نتواصل معك.</p><button className="primary" type="button" onClick={onClose}>تم</button></div>
        : <form className="record-edit-form" onSubmit={submit}>
          {!general && <p className="report-about">عن: <b>{target.title}</b></p>}
          {!general && <fieldset className="report-reasons"><legend>ما المشكلة؟</legend>{reasons.map((key) => <label key={key} className={reason === key ? 'is-on' : ''}><input type="radio" name="reason" checked={reason === key} onChange={() => { setReason(key); setError('') }} />{REPORT_REASONS[key]}</label>)}</fieldset>}
          <label><span>{general ? 'رسالتك *' : 'التفاصيل (اختياري)'}</span><textarea rows={3} maxLength={1000} value={note} onChange={(event) => { setNote(event.target.value); setError('') }} /></label>
          <label><span>رقمك أو بريدك للرد (اختياري)</span><input value={contact} maxLength={120} autoComplete="off" onChange={(event) => setContact(event.target.value)} /></label>
          {error && <div className="context-sheet-error" role="alert">{error}</div>}
          <button className="primary context-sheet-submit" type="submit" disabled={state === 'busy'}>{state === 'busy' ? 'جارٍ الإرسال…' : 'أرسل'}</button>
        </form>}
    </section>
  </div>
}

export default function ReportHost() {
  const [target, setTarget] = useState<ReportTarget | null>(null)
  useEffect(() => onReport(setTarget), [])
  useEffect(() => {
    // The privacy pages link here so anyone can write to the administrators without an account.
    const url = new URL(window.location.href)
    if (!url.searchParams.has('contact')) return
    url.searchParams.delete('contact')
    window.history.replaceState(window.history.state, '', url.toString())
    setTarget({ kind: 'general', id: null, title: '' })
  }, [])
  return target ? createPortal(<Sheet key={target.id ?? 'general'} target={target} onClose={() => setTarget(null)} />, document.body) : null
}
