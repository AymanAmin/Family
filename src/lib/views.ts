import { supabase } from './supabase'
import { visitorKey } from './visit'

const COUNTED = 'sila:views'
type Counted = { id: string; views: number }

/** Counts this person once, and tells the lists behind the page. */
export async function viewStory(id: string): Promise<number> {
  const { data, error } = await supabase!.rpc('view_event_v1', { p_event_id: id, p_visitor_key: visitorKey() })
  if (error) { console.error('view not counted', error); return 0 }
  const views = Number(data)
  window.dispatchEvent(new CustomEvent<Counted>(COUNTED, { detail: { id, views } }))
  return views
}

// Every story on screen asks at once; one request answers them all.
let waiting = new Map<string, ((views: number) => void)[]>()
let timer = 0
async function ask() {
  timer = 0
  const batch = waiting
  waiting = new Map()
  const { data, error } = await supabase!.rpc('count_event_views_v1', { p_event_ids: [...batch.keys()] })
  if (error) return
  const counts = new Map(((data ?? []) as { event_id: string; views: number }[]).map((row) => [row.event_id, Number(row.views)]))
  batch.forEach((listeners, id) => listeners.forEach((listener) => listener(counts.get(id) ?? 0)))
}
export function watchViews(id: string, listener: (views: number) => void) {
  if (!supabase) return () => {}
  let current = true
  const tell = (views: number) => { if (current) listener(views) }
  const changed = (event: Event) => { const detail = (event as CustomEvent<Counted>).detail; if (detail.id === id) tell(detail.views) }
  window.addEventListener(COUNTED, changed)
  waiting.set(id, [...(waiting.get(id) ?? []), tell])
  if (!timer) timer = window.setTimeout((): void => { void ask() }, 60)
  return () => { current = false; window.removeEventListener(COUNTED, changed) }
}
