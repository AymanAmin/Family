import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import RecordShareButton from './RecordShareButton'
import '../modal-position-fix.css'
import '../record-archive.css'

const FamilyPicker = lazy(() => import('./FamilyPicker'))

type EntityType = 'families' | 'people' | 'events'

type Props = {
  entityType: EntityType
  recordId: string
  createdBy: string | null | undefined
  sessionUserId: string | null | undefined
  isAdmin: boolean
  initialData: Record<string, string | number | boolean | null | undefined>
  onSaved?: () => void | Promise<void>
}

const eventLabels: Record<string, string> = {
  death: 'وفاة وعزاء',
  wedding: 'زواج',
  birth: 'مولود',
  naming: 'سماية',
  graduation: 'تخرج ونجاح',
  general: 'خبر عائلي',
  other: 'أخرى',
}

export default function RecordEditButton({
  entityType,
  recordId,
  createdBy,
  sessionUserId,
  isAdmin,
  initialData,
  onSaved,
}: Props) {
  const directCanEdit = Boolean(isAdmin || (sessionUserId && createdBy === sessionUserId))
  const [scopedCanEdit, setScopedCanEdit] = useState(false)
  const canEdit = directCanEdit || scopedCanEdit
  const canArchive = isAdmin && (entityType === 'families' || entityType === 'people')
  const canShare = entityType === 'families' || entityType === 'people'
  // Deleting a person lives with the other admin tools, away from everyday actions.
  const [dangerSlot, setDangerSlot] = useState<HTMLElement | null>(null)
  useEffect(() => {
    setDangerSlot(entityType === 'people' ? document.querySelector<HTMLElement>('.person-danger-slot') : null)
  }, [entityType, recordId, isAdmin])
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [form, setForm] = useState<Record<string, string | number | boolean | null>>(() => normalize(initialData))
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [archiveBusy, setArchiveBusy] = useState(false)
  const [archiveMessage, setArchiveMessage] = useState('')
  const [archiveReason, setArchiveReason] = useState('')
  const [archiveConfirmation, setArchiveConfirmation] = useState('')

  useEffect(() => {
    let cancelled = false

    if (directCanEdit || entityType !== 'families' || !sessionUserId || !supabase) {
      setScopedCanEdit(false)
      return () => { cancelled = true }
    }

    void supabase
      .rpc('can_request_content_edit', { p_entity_type: entityType, p_record_id: recordId })
      .then(({ data, error }) => {
        if (!cancelled) setScopedCanEdit(!error && data === true)
      })

    return () => { cancelled = true }
  }, [directCanEdit, entityType, recordId, sessionUserId])

  useEffect(() => {
    if ((!open && !archiveOpen) || typeof document === 'undefined') return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (open && !busy) setOpen(false)
      if (archiveOpen && !archiveBusy) setArchiveOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open, busy, archiveOpen, archiveBusy])

  const title = useMemo(() => {
    if (entityType === 'families') return 'تعديل بيانات العائلة'
    if (entityType === 'people') return 'تعديل بيانات الشخص'
    return 'تعديل المناسبة'
  }, [entityType])

  const recordLabel = useMemo(() => {
    if (entityType === 'families') return String(initialData.name ?? '').trim()
    if (entityType === 'people') return String(initialData.full_name ?? '').trim()
    return String(initialData.title ?? '').trim()
  }, [entityType, initialData])

  if (!canEdit && !canArchive && !canShare) return null

  function resetAndOpen() {
    setForm(normalize(initialData))
    setMessage('')
    setOpen(true)
  }

  function openArchiveDialog() {
    setArchiveMessage('')
    setArchiveReason('')
    setArchiveConfirmation('')
    setArchiveOpen(true)
  }

  function openPersonPhotoEditor() {
    if (typeof document === 'undefined') return

    let attempts = 0
    const clickPhotoTrigger = () => {
      const trigger = document.querySelector<HTMLButtonElement>('.detail-page .person-photo-admin-trigger:not(.person-google-photo-trigger)')
      if (trigger && !trigger.disabled) {
        trigger.click()
        return
      }

      attempts += 1
      if (attempts < 8) window.setTimeout(clickPhotoTrigger, 100)
    }

    clickPhotoTrigger()
  }

  function setValue(key: string, value: string | number | boolean | null) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function setDeceased(value: boolean) {
    setForm((current) => ({
      ...current,
      is_deceased: value,
      death_date: value ? current.death_date ?? '' : '',
    }))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setMessage('')

    const payload = buildPayload(entityType, form)
    const { error } = await supabase.rpc('request_content_edit', {
      p_entity_type: entityType,
      p_record_id: recordId,
      p_proposed_data: payload,
    })

    setBusy(false)
    if (error) {
      setMessage(error.message)
      return
    }

    setMessage(isAdmin ? 'تم حفظ التعديل مباشرة.' : 'تم إرسال التعديل للإدارة. ستبقى النسخة الحالية ظاهرة حتى الاعتماد.')
    if (isAdmin) await onSaved?.()
    window.setTimeout(() => setOpen(false), 900)
  }

  async function archiveRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !canArchive) return

    if (archiveConfirmation.trim() !== recordLabel) {
      setArchiveMessage(`اكتب الاسم كما هو للتأكيد: ${recordLabel}`)
      return
    }

    setArchiveBusy(true)
    setArchiveMessage('')

    const { error } = await supabase.rpc('archive_community_record', {
      p_entity_type: entityType,
      p_record_id: recordId,
      p_reason: archiveReason.trim() || null,
    })

    if (error) {
      setArchiveBusy(false)
      const lowered = error.message.toLowerCase()
      if (lowered.includes('linked to an active user account')) {
        setArchiveMessage('لا يمكن حذف هذا الفرد لأنه مرتبط بحساب مستخدم نشط. يجب فك ارتباط الحساب أولًا حفاظًا على سلامة بيانات المستخدم.')
        return
      }
      if (lowered.includes('not authorized')) {
        setArchiveMessage('ليست لديك صلاحية حذف هذا السجل.')
        return
      }
      if (lowered.includes('already archived') || lowered.includes('not found')) {
        setArchiveMessage('السجل غير موجود أو تم حذفه مسبقًا.')
        return
      }
      setArchiveMessage(error.message || 'تعذر حذف السجل.')
      return
    }

    await onSaved?.()
    setArchiveBusy(false)
    setArchiveMessage(entityType === 'families' ? 'تم حذف العائلة من الدليل.' : 'تم حذف الفرد من الدليل.')

    window.setTimeout(() => {
      const base = `${window.location.pathname}${window.location.search}#/search`
      window.location.assign(base)
    }, 650)
  }

  const editModal = open && typeof document !== 'undefined' ? createPortal(
    <div className={`record-edit-overlay${entityType === 'people' ? ' person-edit-overlay' : ''}`} role="presentation" onMouseDown={(e) => e.target === e.currentTarget && !busy && setOpen(false)}>
      <section className={`record-edit-sheet${entityType === 'people' ? ' person-edit-sheet' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="record-edit-heading">
          <div><span>{entityType === 'people' ? 'بيانات الشخص' : 'تحرير السجل'}</span><h2>{title}</h2></div>
          <button type="button" onClick={() => !busy && setOpen(false)} aria-label="إغلاق">×</button>
        </div>

        {!isAdmin && <p className="edit-review-note">أي تعديل ترسله سيبقى بانتظار اعتماد الإدارة، ولن تتغير النسخة المنشورة قبل الموافقة.</p>}

        <form className="record-edit-form" onSubmit={submit}>
          {entityType === 'families' && (
            <>
              <label><span>اسم العائلة</span><input required value={String(form.name ?? '')} onChange={(e) => setValue('name', e.target.value)} /></label>
              <label><span>مكان الأصل</span><input value={String(form.origin_place ?? '')} onChange={(e) => setValue('origin_place', e.target.value)} /></label>
              <label><span>نبذة</span><textarea rows={4} value={String(form.description ?? '')} onChange={(e) => setValue('description', e.target.value)} /></label>
            </>
          )}

          {entityType === 'people' && (
            <>
              {isAdmin && <button className="person-edit-photo-launcher" type="button" onClick={openPersonPhotoEditor}>
                <span className="person-edit-photo-launcher-icon" aria-hidden="true">▣</span>
                <span className="person-edit-photo-launcher-copy">
                  <strong>الصورة الشخصية</strong>
                  <small>إضافة صورة جديدة أو استبدال الصورة الحالية</small>
                </span>
                <b>إدارة الصورة</b>
              </button>}

              <label><span>الاسم الكامل</span><input required value={String(form.full_name ?? '')} onChange={(e) => setValue('full_name', e.target.value)} /></label>
              <div className="edit-form-grid">
                <label><span>الجنس</span><select value={String(form.gender ?? '')} onChange={(e) => setValue('gender', e.target.value)}><option value="">غير محدد</option><option value="male">ذكر</option><option value="female">أنثى</option></select></label>
                <label><span>سنة الميلاد</span><input inputMode="numeric" type="number" min="1800" max="2100" value={String(form.birth_year ?? '')} onChange={(e) => setValue('birth_year', e.target.value)} /></label>
              </div>

              <div className={`life-status-card ${Boolean(form.is_deceased) ? 'deceased' : 'alive'}`}>
                <div className="life-status-copy">
                  <span className="life-status-icon">{Boolean(form.is_deceased) ? '✦' : '●'}</span>
                  <div><strong>{Boolean(form.is_deceased) ? 'متوفى' : 'على قيد الحياة'}</strong><small>{Boolean(form.is_deceased) ? 'تاريخ الوفاة اختياري ويمكن استكماله لاحقًا' : 'يمكن تغيير الحالة عند الحاجة'}</small></div>
                </div>
                <label className="life-status-switch"><input type="checkbox" checked={Boolean(form.is_deceased)} onChange={(e) => setDeceased(e.target.checked)} /><span /></label>
              </div>

              {Boolean(form.is_deceased) && (
                <label className="death-date-field"><span>تاريخ الوفاة <small>اختياري</small></span><input type="date" value={String(form.death_date ?? '')} onChange={(e) => setValue('death_date', e.target.value)} /></label>
              )}

              <label><span>نبذة</span><textarea rows={4} value={String(form.description ?? '')} onChange={(e) => setValue('description', e.target.value)} /></label>
            </>
          )}

          {entityType === 'events' && (
            <>
              {String(form.event_type) in eventLabels && <label><span>نوع المناسبة</span><select value={String(form.event_type ?? 'general')} onChange={(e) => setValue('event_type', e.target.value)}>{Object.entries(eventLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>}
              <label><span>العنوان</span><input required value={String(form.title ?? '')} onChange={(e) => setValue('title', e.target.value)} /></label>
              <div className="edit-form-grid">
                <label><span>التاريخ</span><input type="date" value={String(form.event_date ?? '')} onChange={(e) => setValue('event_date', e.target.value)} /></label>
                {form.event_type !== 'community' && <Suspense fallback={<div className="picker-skeleton compact">جارٍ تجهيز بحث العائلات…</div>}>
                  <FamilyPicker
                    label="العائلة"
                    value={String(form.family_id ?? '')}
                    onChange={(familyId) => setValue('family_id', familyId)}
                    emptyLabel="بدون عائلة محددة"
                  />
                </Suspense>}
              </div>
              <label><span>المكان</span><input value={String(form.location_name ?? '')} onChange={(e) => setValue('location_name', e.target.value)} /></label>
              <label><span>التفاصيل</span><textarea rows={form.event_type === 'community' ? 10 : 4} value={String(form.description ?? '')} onChange={(e) => setValue('description', e.target.value)} /></label>
            </>
          )}

          {message && <div className="record-edit-message">{message}</div>}
          <button className="primary" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : isAdmin ? 'حفظ التعديل' : 'إرسال التعديل للمراجعة'}</button>
        </form>
      </section>
    </div>,
    document.body,
  ) : null

  const archiveModal = archiveOpen && canArchive && typeof document !== 'undefined' ? createPortal(
    <div className="record-archive-overlay" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && !archiveBusy && setArchiveOpen(false)}>
      <section className="record-archive-sheet" role="dialog" aria-modal="true" aria-labelledby={`archive-title-${recordId}`}>
        <div className="record-archive-heading">
          <div><span>إجراء إداري حساس</span><h2 id={`archive-title-${recordId}`}>{entityType === 'families' ? 'حذف العائلة' : 'حذف الفرد'}</h2></div>
          <button type="button" onClick={() => !archiveBusy && setArchiveOpen(false)} aria-label="إغلاق">×</button>
        </div>

        <div className="record-archive-warning">
          <span aria-hidden="true">!</span>
          <div>
            <strong>سيختفي «{recordLabel}» من الدليل والبحث مباشرة.</strong>
            <small>{entityType === 'families'
              ? 'لن يتم حذف أفراد العائلة أو المناسبات المرتبطة بها. تُحفظ الروابط التاريخية داخليًا لتجنب فقدان بيانات النسب.'
              : 'لن يتم إتلاف علاقات القرابة أو المشاركات التاريخية فعليًا. وإذا كان الفرد مرتبطًا بحساب مستخدم نشط فسيتم منع الحذف.'}</small>
          </div>
        </div>

        <form className="record-archive-form" onSubmit={archiveRecord}>
          <label>
            <span>سبب الحذف</span>
            <textarea maxLength={500} value={archiveReason} onChange={(e) => setArchiveReason(e.target.value)} placeholder="اختياري — مثال: سجل مكرر أو أضيف بالخطأ" />
          </label>
          <label>
            <span>تأكيد الاسم</span>
            <small>اكتب الاسم التالي كما هو: <strong>{recordLabel}</strong></small>
            <input value={archiveConfirmation} onChange={(e) => setArchiveConfirmation(e.target.value)} autoComplete="off" required />
          </label>

          {archiveMessage && <div className="record-archive-message" role="status">{archiveMessage}</div>}

          <div className="record-archive-actions">
            <button className="record-archive-cancel" type="button" disabled={archiveBusy} onClick={() => setArchiveOpen(false)}>إلغاء</button>
            <button className="record-archive-confirm" type="submit" disabled={archiveBusy || archiveConfirmation.trim() !== recordLabel}>{archiveBusy ? 'جارٍ الحذف…' : 'تأكيد الحذف'}</button>
          </div>
        </form>
      </section>
    </div>,
    document.body,
  ) : null

  const archiveButton = canArchive
    ? <button className="record-archive-trigger" type="button" onClick={openArchiveDialog}>{entityType === 'families' ? 'حذف العائلة' : 'حذف الفرد'}</button>
    : null

  return (
    <>
      <div className="record-action-group">
        {canShare && <RecordShareButton entityType={entityType as 'families' | 'people'} recordId={recordId} name={String(initialData.full_name ?? initialData.name ?? '')} />}
        {canEdit && <button className="record-edit-trigger" type="button" onClick={resetAndOpen}>تعديل</button>}
        {archiveButton && !dangerSlot && archiveButton}
      </div>
      {archiveButton && dangerSlot && createPortal(archiveButton, dangerSlot)}
      {editModal}
      {archiveModal}
    </>
  )
}

function normalize(input: Props['initialData']): Record<string, string | number | boolean | null> {
  const result: Record<string, string | number | boolean | null> = {}
  for (const [key, value] of Object.entries(input)) result[key] = value ?? ''
  return result
}

function buildPayload(entityType: EntityType, form: Record<string, string | number | boolean | null>) {
  if (entityType === 'families') {
    return { name: String(form.name ?? '').trim(), origin_place: String(form.origin_place ?? '').trim(), description: String(form.description ?? '').trim() }
  }
  if (entityType === 'people') {
    const deceased = Boolean(form.is_deceased)
    return {
      full_name: String(form.full_name ?? '').trim(),
      gender: String(form.gender ?? ''),
      birth_year: String(form.birth_year ?? ''),
      is_deceased: deceased,
      death_date: deceased ? String(form.death_date ?? '').trim() : '',
      description: String(form.description ?? '').trim(),
    }
  }
  return {
    event_type: String(form.event_type ?? 'general'),
    title: String(form.title ?? '').trim(),
    family_id: String(form.family_id ?? ''),
    event_date: String(form.event_date ?? ''),
    location_name: String(form.location_name ?? '').trim(),
    description: String(form.description ?? '').trim(),
  }
}