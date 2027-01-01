import { usePending } from '../lib/pending'

const fields: Record<string, string> = { full_name: 'الاسم', gender: 'الجنس', birth_year: 'سنة الميلاد', is_deceased: 'حالة الحياة', death_date: 'تاريخ الوفاة', description: 'النبذة', title: 'العنوان', event_type: 'النوع', event_date: 'التاريخ', location_name: 'المكان' }
const listed = (words: string[]) => words.length > 1 ? `${words.slice(0, -1).join(' و')} و${words[words.length - 1]}` : words[0] ?? ''

/** Tells the member that what he is looking at is his own and still waiting. Nothing for anyone else. */
export default function PendingNotice({ type, id }: { type: 'people' | 'events'; id: string }) {
  const waiting = usePending()
  const isNew = (type === 'people' ? waiting.people : waiting.events).includes(id)
  const edit = waiting.edits.find((item) => item.type === type && item.id === id)
  const changed = edit ? Object.keys(edit.data).map((key) => fields[key]).filter(Boolean) : []
  const parts = [!isNew && edit && `تعديلك${changed.length && changed.length < 5 ? ` على ${listed(changed)}` : ''}`, type === 'people' && waiting.photos.some((item) => item.id === id) && 'صورتك المرسلة'].filter((item): item is string => Boolean(item))
  if (!isNew && !parts.length) return null
  return <p className="pending-notice" role="status"><b>قيد المراجعة</b><span>{isNew ? 'تراه أنت فقط حتى توافق الإدارة.' : `${listed(parts)} ${parts.length > 1 ? 'لا يظهران' : edit ? 'لا يظهر' : 'لا تظهر'} لغيرك حتى توافق الإدارة.`}</span></p>
}
