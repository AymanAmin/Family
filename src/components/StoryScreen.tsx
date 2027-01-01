import { shown, usePending, withEdits } from '../lib/pending'
import PendingNotice from './PendingNotice'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ago, loadPublisher, STORY, type Publisher } from '../lib/comments'
import { closeOverlay } from '../lib/overlayPage'
import { supabase } from '../lib/supabase'
import { publishesDirectly } from '../lib/roles'
import { viewStory } from '../lib/views'
import { eventBlessing, eventGlyphLabel } from '../lib/eventTypes'
import { openReport } from '../lib/reports'
import Comments from './Comments'
import DeleteStory from './DeleteStory'
import EventScene from './EventScene'
import EventShareButton from './EventShareButton'
import Face from './Face'
import { storyDate, type Story as ListStory } from './NewsStory'
import MemoryPhotos from './MemoryPhotos'
import Reaction from './Reaction'
import RecordEditButton from './RecordEditButton'
import { SeenBy } from './ViewCount'

type Person = { id: string; full_name: string; gender: string | null; photo_url: string | null }
type Story = Omit<ListStory, 'people'> & { people: { id: string; name: string; gender: string | null; photo: string | null }[] }
type Row = Omit<ListStory, 'family_name' | 'people'> & { families: { name: string } | { name: string }[] | null; photo_paths: string[] | null; event_people: { people: Person | Person[] | null }[] | null }
const one = <T,>(value: T | T[] | null) => Array.isArray(value) ? value[0] ?? null : value

function openPerson(id: string) {
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = `/person/${id}`
  window.location.assign(url.toString())
}

/** One piece of news on a page of its own, with what people said about it. */
export default function StoryScreen({ id }: { id: string }) {
  const [story, setStory] = useState<Story | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading')
  const [user, setUser] = useState<{ id: string; admin: boolean; publishes: boolean } | null>(null)

  const [publisher, setPublisher] = useState<Publisher | null>(null)
  const [views, setViews] = useState(0)
  const [deleting, setDeleting] = useState(false)
  const menu = useRef<HTMLDetailsElement>(null)
  const hidden = usePending().events.includes(id)
  const facts = story ? [storyDate(story.event_date), story.location_name || story.family_name].filter(Boolean).join(' · ') : ''
  const blessing = story ? eventBlessing(story.event_type, story.description, story.people.length === 1 ? story.people[0].gender : null) : ''
  function write() {
    const box = document.querySelector<HTMLElement>('.comments-foot textarea, .comments-foot button')
    box?.focus()
  }

  const load = useCallback(async () => {
    if (!/^[0-9a-f-]{36}$/i.test(id)) { setState('missing'); return }
    const { data, error } = await supabase!.from('events')
      .select('id,event_type,title,description,event_date,location_name,family_id,created_by,photo_paths,families(name),event_people(people(id,full_name,gender,photo_url))')
      .eq('id', id).or(shown()).maybeSingle()
    if (error) { console.error('story not loaded', error); setState('failed'); return }
    if (!data) { setState('missing'); return }
    const row = withEdits('events', data as unknown as Row)
    setStory({ ...row, photos: row.photo_paths ?? [], family_name: one(row.families)?.name ?? null, people: (row.event_people ?? []).map((item) => one(item.people)).filter((person): person is Person => Boolean(person)).map((person) => ({ id: person.id, name: person.full_name, gender: person.gender, photo: person.photo_url })) })
    setState('ready')
  }, [id])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    let current = true
    if (state === 'ready') void loadPublisher(id).then((found) => { if (current) setPublisher(found) })
    if (state === 'ready') void viewStory(id).then((count) => { if (current) setViews(count) })
    return () => { current = false }
  }, [id, state])
  useEffect(() => {
    const away = (event: Event) => { if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [])

  useEffect(() => {
    let current = true
    const know = async (userId: string | undefined) => {
      if (!userId) { if (current) setUser(null); return }
      const { data } = await supabase!.from('profiles').select('role').eq('id', userId).maybeSingle()
      if (current) setUser({ id: userId, admin: ['admin', 'super_admin'].includes((data as { role?: string } | null)?.role ?? ''), publishes: publishesDirectly((data as { role?: string } | null)?.role) })
    }
    void supabase!.auth.getSession().then(({ data }) => know(data.session?.user.id))
    const { data: { subscription } } = supabase!.auth.onAuthStateChange((_event, session) => { window.setTimeout(() => { void know(session?.user.id) }, 0) })
    return () => { current = false; subscription.unsubscribe() }
  }, [])

  return <section className="story-screen" aria-label="الخبر">
    <header className="story-head">
      <button type="button" onClick={() => closeOverlay(STORY)} aria-label="رجوع"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></button>
      <strong>{story ? eventGlyphLabel(story.event_type) : 'الخبر'}</strong>
      {story && <details ref={menu} className="story-menu"><summary aria-label="خيارات الخبر"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg></summary><div onClick={() => { if (menu.current) menu.current.open = false }}>
        <RecordEditButton entityType="events" recordId={story.id} createdBy={story.created_by} sessionUserId={user?.id} isAdmin={user?.admin ?? false} publishes={user?.publishes ?? false} onSaved={load}
          initialData={{ event_type: story.event_type, title: story.title, family_id: story.family_id, event_date: story.event_date, location_name: story.location_name, description: story.description }} />
        <button type="button" onClick={() => openReport({ kind: 'event', id: story.id, title: story.title })}>أبلغ عن مشكلة</button>
        {user && (user.admin || user.id === story.created_by) && <button className="is-danger" type="button" onClick={() => setDeleting(true)}>حذف الخبر</button>}
      </div></details>}
    </header>
    {deleting && story && <DeleteStory id={story.id} title={story.title} photos={story.photos?.length ?? 0} onClose={() => setDeleting(false)} />}
    {state === 'loading' ? <div className="news-card-skeleton" aria-label="جارٍ تحميل الخبر" />
      : state === 'failed' ? <div className="empty-state"><strong>تعذر تحميل الخبر</strong><button type="button" onClick={() => { setState('loading'); void load() }}>حاول مرة أخرى</button></div>
        : !story ? <div className="empty-state"><strong>هذا الخبر غير موجود</strong><span>ربما أُزيل من الموقع.</span></div>
          : <><article className={`story-page tone-${story.event_type}`}>
            {story.photos?.length ? <MemoryPhotos paths={story.photos} title={story.title} /> : <div className="story-page-picture"><EventScene type={story.event_type} /></div>}
            <div className="story-page-body">
              {publisher && <div className="story-by"><Face photo={publisher.photo} gender={publisher.gender} name={publisher.name} /><div>{publisher.person_id ? <button type="button" onClick={() => openPerson(publisher.person_id!)}>{publisher.name}</button> : <b>{publisher.name}</b>}<span>نشر الخبر · {ago(publisher.published_at)}</span></div></div>}
              <h1>{story.title}</h1>
              {(facts || views > 0) && <p className="story-facts">{facts && <span>{facts}</span>}<SeenBy views={views} /></p>}
              {story.description && <p className="story-words">{story.description}</p>}
              {blessing && <p className="story-wish">{blessing}</p>}
              {story.people.length > 0 && <div className="story-faces">{story.people.map((person) => <button key={person.id} type="button" onClick={() => openPerson(person.id)}><Face photo={person.photo} gender={person.gender} name={person.name} /><span>{person.name}</span></button>)}</div>}
            </div>
            <PendingNotice type="events" id={story.id} />
            {!hidden && <div className="story-bar">
              <Reaction eventId={story.id} type={story.event_type} />
              <button className="story-write" type="button" onClick={write}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" /></svg>علّق</button>
              <EventShareButton event={{ id: story.id, event_type: story.event_type, title: story.title, description: story.description, event_date: story.event_date, location_name: story.location_name, family_name: story.family_name, people: story.people, photos: story.photos }} />
            </div>}
          </article>{!hidden && <Comments eventId={story.id} grief={story.event_type === 'death'} user={user} />}</>}
  </section>
}
