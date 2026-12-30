import { useCallback, useEffect, useState } from 'react'
import { publishPersonPhoto } from '../lib/personPhotoUpload'
import { supabase } from '../lib/supabase'
import { notifyPersonPhotoUpdated } from './PersonPhotoEverywhere'

type Row = { id: string; person_id: string; person_name: string; current_photo: string | null; image_data: string; requester_name: string; created_at: string; total: number }

/** Pictures members suggested. Nobody else sees them until one of these buttons is pressed. */
export default function PhotoRequests() {
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const { data, error: failure } = await supabase!.rpc('list_person_photo_requests_v1', { p_limit: 12 })
    if (!failure) setRows((data ?? []) as Row[])
  }, [])
  useEffect(() => { void load() }, [load])

  async function review(row: Row, approved: boolean) {
    setBusy(row.id)
    setError('')
    try {
      if (approved) {
        const url = await publishPersonPhoto(row.person_id, await (await fetch(row.image_data)).blob())
        notifyPersonPhotoUpdated(row.person_name, url)
      }
      const { error: failure } = await supabase!.rpc('review_person_photo_v1', { p_request_id: row.id, p_approved: approved })
      if (failure) throw failure
      await load()
    } catch (failure) { console.error('photo review failed', failure); setError('تعذر حفظ القرار. حاول مرة أخرى.') }
    setBusy('')
  }

  if (!rows.length) return null
  return <section className="photo-requests" aria-label="صور تنتظر الاعتماد">
    <h3>صور تنتظر الاعتماد ({rows[0].total})</h3>
    {error && <div className="context-sheet-error" role="alert">{error}</div>}
    <ul>{rows.map((row) => <li key={row.id}>
      <div className="photo-pair">{row.current_photo && <figure><img src={row.current_photo} alt="" referrerPolicy="no-referrer" /><figcaption>الحالية</figcaption></figure>}<figure><img src={row.image_data} alt={`الصورة المقترحة لـ ${row.person_name}`} />{row.current_photo && <figcaption>المقترحة</figcaption>}</figure></div>
      <div><strong>{row.person_name}</strong><small>أرسلها {row.requester_name}</small>
        <div className="photo-decision"><button type="button" className="approve" disabled={Boolean(busy)} onClick={() => void review(row, true)}>{busy === row.id ? '…' : 'اعتماد'}</button><button type="button" className="reject" disabled={Boolean(busy)} onClick={() => void review(row, false)}>رفض</button></div></div>
    </li>)}</ul>
  </section>
}
