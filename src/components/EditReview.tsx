import { useCallback, useEffect, useState } from 'react'
import { openStory } from '../lib/comments'
import { supabase } from '../lib/supabase'
import Face from './Face'

type Details = {
  request_id: string
  entity_type: string
  record_id: string
  requester_name: string
  created_at: string
  current_data: Record<string, unknown>
  proposed_data: Record<string, unknown>
}

const fieldLabels: Record<string, string> = {
  name: 'اسم العائلة',
  origin_place: 'مكان الأصل',
  description: 'النبذة / الوصف',
  full_name: 'الاسم الكامل',
  gender: 'الجنس',
  birth_year: 'سنة الميلاد',
  is_deceased: 'الحالة',
  death_date: 'تاريخ الوفاة',
  family_id: 'العائلة الأساسية',
  family_name: 'العائلة الأساسية',
  event_type: 'نوع المناسبة',
  title: 'العنوان',
  event_date: 'التاريخ',
  location_name: 'المكان',
  relation_type: 'نوع صلة القرابة',
  notes: 'الملاحظة / المصدر',
}

const relationLabels: Record<string, string> = {
  parent: 'والد أو والدة',
  child: 'ابن أو ابنة',
  spouse: 'زوج أو زوجة',
  sibling: 'أخ أو أخت',
  guardian: 'ولي أو وصي',
  other: 'صلة أخرى',
}

const eventLabels: Record<string, string> = {
  death: 'وفاة وعزاء', wedding: 'زواج', birth: 'مولود', naming: 'سماية', graduation: 'تخرج ونجاح', general: 'مناسبة عامة', other: 'أخرى',
}

function valueText(key: string, value: unknown, companion?: Record<string, unknown>, female = false) {
  if (key === 'family_id') return String(companion?.family_name ?? 'بدون عائلة محددة')
  if (key === 'gender') return value === 'female' ? 'أنثى' : value === 'male' ? 'ذكر' : 'غير محدد'
  if (key === 'is_deceased') return value === true || value === 'true' ? (female ? 'متوفاة' : 'متوفى') : 'على قيد الحياة'
  if (key === 'relation_type') return relationLabels[String(value ?? '')] || String(value ?? 'غير محدد')
  if (key === 'event_type') return eventLabels[String(value ?? '')] || String(value ?? 'غير محدد')
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'نعم' : 'لا'
  if (key.endsWith('_date')) return new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { dateStyle: 'medium' }).format(new Date(String(value)))
  return String(value)
}

const kinds: Record<string, string> = { people: 'تعديل بيانات شخص', families: 'تعديل سجل عائلي', events: 'تعديل خبر', person_relationships: 'تعديل صلة قرابة' }

/** One suggested change: whose record it is, what it says now, and what it would say. Nothing can be approved before that is on screen. */
export default function EditReview({ requestId, busy, onOpenPerson, onReview }: { requestId: string; busy: boolean; onOpenPerson: (id: string) => void; onReview: (status: 'approved' | 'rejected') => void }) {
  const [details, setDetails] = useState<Details | null>(null)
  const [photo, setPhoto] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    setFailed(false)
    const { data, error } = await supabase!.rpc('get_edit_request_review_details', { p_request_id: requestId })
    const row = (Array.isArray(data) ? data[0] : null) as Details | null
    if (error || !row) { console.error('edit request not loaded', error); setFailed(true); return }
    setDetails(row)
    if (row.entity_type !== 'people') return
    const { data: person } = await supabase!.from('people').select('photo_url').eq('id', row.record_id).maybeSingle()
    setPhoto((person as { photo_url?: string | null } | null)?.photo_url ?? null)
  }, [requestId])
  useEffect(() => { void load() }, [load])

  if (failed) return <article className="edit-review"><div className="comments-empty"><p>تعذر تحميل هذا الطلب.</p><button type="button" onClick={() => void load()}>حاول مرة أخرى</button></div></article>
  if (!details) return <article className="edit-review" aria-label="جارٍ تحميل الطلب"><div className="lazy-panel-skeleton" /></article>

  const { current_data: now, proposed_data: next } = details
  const female = now.gender === 'female'
  const name = String(now.full_name ?? now.name ?? now.title ?? ([now.source_person, now.target_person].filter(Boolean).join(' و') || 'سجل غير معروف'))
  const changes = Object.keys(next).filter((key) => key !== 'family_name')
  const open = details.entity_type === 'people' ? () => onOpenPerson(details.record_id) : details.entity_type === 'events' ? () => openStory(details.record_id) : null

  return <article className="edit-review">
    <header>
      {details.entity_type === 'people' && <Face photo={photo} gender={female ? 'female' : 'male'} name={name} />}
      <div><small>{kinds[details.entity_type] ?? 'تعديل سجل'}</small><h3>{name}</h3>{details.entity_type === 'people' && Boolean(now.birth_year) && <small>مواليد {String(now.birth_year)}</small>}</div>
    </header>
    <dl>{changes.map((key) => <div key={key}>
      <dt>{fieldLabels[key] || key}</dt>
      <dd><span><small>الآن</small>{valueText(key, now[key], now, female)}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg><span className="is-next"><small>يصبح</small>{valueText(key, next[key], next, next.gender ? next.gender === 'female' : female)}</span></dd>
    </div>)}</dl>
    <p className="edit-review-by">اقترحه <b>{details.requester_name}</b> · {new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { dateStyle: 'medium' }).format(new Date(details.created_at))}{open && <button type="button" onClick={open}>{details.entity_type === 'people' ? 'افتح الملف' : 'افتح الخبر'}</button>}</p>
    <div className="review-actions"><button type="button" className="approve" disabled={busy} onClick={() => onReview('approved')}>{busy ? 'جارٍ الحفظ…' : 'اعتماد'}</button><button type="button" className="reject" disabled={busy} onClick={() => onReview('rejected')}>رفض</button></div>
  </article>
}
