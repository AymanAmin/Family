import { shown, withEdits } from '../lib/pending'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { eventGlyphLabel } from '../lib/eventTypes'
import { eventIcon } from '../lib/heritage'
import { HeritageIcon } from './Heritage'
import { openStory } from '../lib/comments'
import { openMemories } from './MemoriesHost'

type EventRow = { id: string; event_type: string; title: string; event_date: string | null; location_name: string | null; status?: string }

const formatDate = (value: string | null) => value
  ? new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value))
  : ''

export default function PersonEvents({ personId, onOpenNews }: { personId: string; onOpenNews: () => void }) {
  const [rows, setRows] = useState<EventRow[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!supabase) return
    let cancelled = false
    setRows(null)
    setFailed(false)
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
        setRows([...unique.values()].sort((a, b) => (b.event_date ?? '').localeCompare(a.event_date ?? '')))
      })
    return () => { cancelled = true }
  }, [personId])

  if (failed) return <div className="empty-state"><strong>تعذر تحميل الأخبار</strong><span>تأكد من الاتصال ثم أعد فتح الملف.</span></div>
  if (!rows) return <div className="lazy-panel-skeleton" aria-label="جارٍ تحميل الأخبار" />
  if (!rows.length) return <div className="empty-state"><strong>لا توجد أخبار عن هذا الشخص بعد</strong><span>تظهر هنا مناسباته بعد نشرها.</span></div>

  return (
    <section className="person-events">
      <ul>
        {rows.map((event) => (
          <li key={event.id}>
            <button className={`event-row tone-${event.event_type}`} type="button" onClick={event.event_type === 'memory' ? openMemories : () => openStory(event.id)}>
              <i className="event-row-icon"><HeritageIcon name={eventIcon(event.event_type)} /></i>
              <span><small>{eventGlyphLabel(event.event_type)}</small><strong>{event.title}</strong><em>{[formatDate(event.event_date), event.location_name].filter(Boolean).join(' · ')}</em></span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
