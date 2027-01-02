import { shown, withEdits } from '../lib/pending'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { eventGlyphLabel } from '../lib/eventTypes'
import { eventIcon } from '../lib/heritage'
import { HeritageIcon } from './Heritage'
import { accountsOf } from '../lib/publishers'
import { openStory } from '../lib/comments'
import { openMemories } from './MemoriesHost'

type EventRow = { id: string; event_type: string; title: string; event_date: string | null; location_name: string | null; status?: string }

const formatDate = (value: string | null) => value
  ? new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value))
  : ''

const COLUMNS = 'id,event_type,title,event_date,location_name,status,created_by'
const newestFirst = (rows: EventRow[]) => rows.sort((a, b) => (b.event_date ?? '').localeCompare(a.event_date ?? ''))

/** What he sent in himself; the list above it stands even when this does not arrive. */
async function loadPublished(personId: string): Promise<EventRow[]> {
  try {
    const accounts = await accountsOf(personId)
    if (!accounts.length) return []
    const { data, error } = await supabase!.from('events').select(COLUMNS).eq('status', 'approved').in('created_by', accounts).order('event_date', { ascending: false }).limit(60)
    if (error) throw error
    return newestFirst((data ?? []).map((row) => withEdits('events', row as EventRow)))
  } catch (error) {
    console.error('published news not loaded', error)
    return []
  }
}

export default function PersonEvents({ personId, gender }: { personId: string; gender?: string | null }) {
  const [published, setPublished] = useState<EventRow[] | null>(null)
  const [rows, setRows] = useState<EventRow[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!supabase) return
    let cancelled = false
    setRows(null)
    setFailed(false)
    setPublished(null)
    void loadPublished(personId).then((list) => { if (!cancelled) setPublished(list) })
    void supabase
      .from('event_people')
      .select('event_id,events!inner(id,event_type,title,event_date,location_name,status,created_by)')
      .eq('person_id', personId)
      .or(shown(), { referencedTable: 'events' })
      .limit(60)
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) { setFailed(true); return }
        const unique = new Map<string, EventRow>()
        for (const item of data ?? []) {
          const event = (Array.isArray(item.events) ? item.events[0] : item.events) as EventRow | undefined
          if (event) unique.set(event.id, withEdits('events', event))
        }
        setRows(newestFirst([...unique.values()]))
      })
    return () => { cancelled = true }
  }, [personId])

  if (failed) return <div className="empty-state"><strong>تعذر تحميل الأخبار</strong><span>تأكد من الاتصال ثم أعد فتح الملف.</span></div>
  if (!rows || (!rows.length && !published)) return <div className="lazy-panel-skeleton" aria-label="جارٍ تحميل الأخبار" />
  const sent = (published ?? []).filter((event) => !rows.some((row) => row.id === event.id))
  const female = gender === 'female'
  if (!rows.length && !sent.length) return <div className="empty-state"><strong>لا توجد أخبار لهذا الشخص بعد</strong><span>تظهر هنا {female ? 'مناسباتها والأخبار التي تنشرها' : 'مناسباته والأخبار التي ينشرها'}.</span></div>

  const list = (title: string, events: EventRow[]) => events.length > 0 && <section className="person-events">
    <h3>{title}<b>{events.length}</b></h3>
    <ul>
      {events.map((event) => (
        <li key={event.id}>
          <button className={`event-row tone-${event.event_type}`} type="button" onClick={event.event_type === 'memory' ? openMemories : () => openStory(event.id)}>
            <i className="event-row-icon"><HeritageIcon name={eventIcon(event.event_type)} /></i>
            <span><small>{eventGlyphLabel(event.event_type)}</small><strong>{event.title}</strong><em>{[formatDate(event.event_date), event.location_name].filter(Boolean).join(' · ')}</em></span>
          </button>
        </li>
      ))}
    </ul>
  </section>
  return <>
    {list(female ? 'أخبار ذُكرت فيها' : 'أخبار ذُكر فيها', rows)}
    {list(female ? 'أخبار نشرتها' : 'أخبار نشرها', sent)}
  </>
}
