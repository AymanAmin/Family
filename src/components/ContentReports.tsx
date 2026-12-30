import { useCallback, useEffect, useState } from 'react'
import { REPORT_REASONS, type ReportReason } from '../lib/reports'
import { supabase } from '../lib/supabase'
import { openStory } from '../lib/comments'
import { openMemories } from './MemoriesHost'

type Row = { id: string; kind: 'event' | 'person' | 'comment' | 'general'; record_id: string | null; record_title: string | null; event_type: string | null; reason: ReportReason; note: string | null; contact: string | null; reporter_name: string | null; created_at: string; total: number }

/** What people reported. Hiding takes news or a memory off the site; people are corrected in their own page. */
export default function ContentReports({ onOpenPerson }: { onOpenPerson: (id: string) => void }) {
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState('')
  const [sure, setSure] = useState('')
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    const { data, error: failure } = await supabase!.rpc('list_content_reports_v1', { p_limit: 20 })
    if (!failure) setRows((data ?? []) as Row[])
  }, [])
  useEffect(() => { void load() }, [load])

  async function close(row: Row, hide: boolean) {
    if (hide && sure !== row.id) { setSure(row.id); return }
    setBusy(row.id)
    setError('')
    const { error: failure } = await supabase!.rpc('close_content_report_v1', { p_report_id: row.id, p_hide: hide })
    if (failure) { console.error('report not closed', failure); setError('تعذر حفظ القرار. حاول مرة أخرى.') }
    setSure('')
    await load()
    setBusy('')
  }

  if (!rows.length) return null
  return <section className="photo-requests content-reports" aria-label="بلاغات الناس">
    <h3>بلاغات ورسائل ({rows[0].total})</h3>
    {error && <div className="context-sheet-error" role="alert">{error}</div>}
    <ul>{rows.map((row) => <li key={row.id}><div>
      <strong>{row.kind === 'general' ? 'رسالة إلى الإدارة' : row.record_title ?? 'سجل محذوف'}</strong>
      <small>{row.kind !== 'general' && `${REPORT_REASONS[row.reason]} · `}{row.reporter_name ?? 'زائر'}</small>
      {row.note && <p>{row.note}</p>}
      {row.contact && <p dir="auto">للرد: {row.contact}</p>}
      <div className="photo-decision">
        {row.kind === 'person' && row.record_id && <button type="button" onClick={() => onOpenPerson(row.record_id!)}>افتح الملف</button>}
        {row.kind === 'event' && row.record_id && (row.event_type === 'memory' ? <button type="button" onClick={openMemories}>افتح الذكريات</button> : <button type="button" onClick={() => openStory(row.record_id!)}>افتح الخبر</button>)}
        <button type="button" className="approve" disabled={Boolean(busy)} onClick={() => void close(row, false)}>تمت المعالجة</button>
        {(row.kind === 'event' || row.kind === 'comment') && <button type="button" className="reject" disabled={Boolean(busy)} onClick={() => void close(row, true)}>{sure === row.id ? 'تأكيد' : row.kind === 'comment' ? 'احذف التعليق' : 'أخفه من الموقع'}</button>}
      </div>
    </div></li>)}</ul>
  </section>
}
