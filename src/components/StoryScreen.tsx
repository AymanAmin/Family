import { useCallback, useEffect, useState } from 'react'
import { STORY } from '../lib/comments'
import { closeOverlay } from '../lib/overlayPage'
import { supabase } from '../lib/supabase'
import Comments from './Comments'
import NewsStory, { type Story } from './NewsStory'

type Row = Omit<Story, 'family_name' | 'people'> & { families: { name: string } | { name: string }[] | null; event_people: { people: { id: string; full_name: string } | { id: string; full_name: string }[] | null }[] | null }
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
  const [user, setUser] = useState<{ id: string; admin: boolean } | null>(null)

  const load = useCallback(async () => {
    if (!/^[0-9a-f-]{36}$/i.test(id)) { setState('missing'); return }
    const { data, error } = await supabase!.from('events')
      .select('id,event_type,title,description,event_date,location_name,family_id,created_by,families(name),event_people(people(id,full_name))')
      .eq('id', id).eq('status', 'approved').maybeSingle()
    if (error) { console.error('story not loaded', error); setState('failed'); return }
    if (!data) { setState('missing'); return }
    const row = data as unknown as Row
    setStory({ ...row, family_name: one(row.families)?.name ?? null, people: (row.event_people ?? []).map((item) => one(item.people)).filter((person): person is { id: string; full_name: string } => Boolean(person)).map((person) => ({ id: person.id, name: person.full_name })) })
    setState('ready')
  }, [id])
  useEffect(() => { void load() }, [load])

  useEffect(() => {
    let current = true
    const know = async (userId: string | undefined) => {
      if (!userId) { if (current) setUser(null); return }
      const { data } = await supabase!.from('profiles').select('role').eq('id', userId).maybeSingle()
      if (current) setUser({ id: userId, admin: ['admin', 'super_admin'].includes((data as { role?: string } | null)?.role ?? '') })
    }
    void supabase!.auth.getSession().then(({ data }) => know(data.session?.user.id))
    const { data: { subscription } } = supabase!.auth.onAuthStateChange((_event, session) => { window.setTimeout(() => { void know(session?.user.id) }, 0) })
    return () => { current = false; subscription.unsubscribe() }
  }, [])

  return <section className="story-screen gazette" aria-label="الخبر">
    <header className="story-screen-head"><button type="button" onClick={() => closeOverlay(STORY)}><span aria-hidden="true">→</span>رجوع</button></header>
    {state === 'loading' ? <div className="news-card-skeleton" aria-label="جارٍ تحميل الخبر" />
      : state === 'failed' ? <div className="empty-state"><strong>تعذر تحميل الخبر</strong><button type="button" onClick={() => { setState('loading'); void load() }}>حاول مرة أخرى</button></div>
        : !story ? <div className="empty-state"><strong>هذا الخبر غير موجود</strong><span>ربما أُزيل من الموقع.</span></div>
          : <><NewsStory variant="lead" page story={story} sessionUserId={user?.id} isAdmin={user?.admin ?? false} onOpenPerson={openPerson} onSaved={load} /><Comments eventId={story.id} grief={story.event_type === 'death'} user={user} /></>}
  </section>
}
