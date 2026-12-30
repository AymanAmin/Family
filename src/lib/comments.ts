import { supabase } from './supabase'
import { openOverlay } from './overlayPage'

export const STORY = 'story'
/** The news someone wanted to comment on before signing in. */
export const AFTER_LOGIN = 'sila:story-after-login'
export const openStory = (id: string) => openOverlay(STORY, id)

export type Comment = { id: string; body: string; author_name: string; author_person_id: string | null; author_photo: string | null; author_gender: string | null; created_at: string; is_mine: boolean; total: number }
export const COMMENTS_PAGE = 30

export async function loadComments(eventId: string, before: string | null): Promise<Comment[]> {
  const { data, error } = await supabase!.rpc('list_event_comments_v1', { p_event_id: eventId, p_before: before, p_limit: COMMENTS_PAGE })
  if (error) throw error
  return (data ?? []) as Comment[]
}
export type Publisher = { name: string; person_id: string | null; photo: string | null; gender: string | null; published_at: string }
export async function loadPublisher(eventId: string): Promise<Publisher | null> {
  const { data, error } = await supabase!.rpc('get_event_publisher_v1', { p_event_id: eventId })
  if (error) { console.error('publisher not loaded', error); return null }
  return ((data ?? []) as Publisher[])[0] ?? null
}
export async function addComment(eventId: string, body: string) {
  const { error } = await supabase!.rpc('add_event_comment_v1', { p_event_id: eventId, p_body: body })
  if (error) throw error
}
export async function removeComment(id: string) {
  const { error } = await supabase!.rpc('remove_event_comment_v1', { p_comment_id: id })
  if (error) throw error
}

// Every story on screen asks at once; one request answers them all.
let waiting = new Map<string, ((count: number) => void)[]>()
let timer = 0
async function ask() {
  timer = 0
  const batch = waiting
  waiting = new Map()
  const { data, error } = await supabase!.rpc('count_event_comments_v1', { p_event_ids: [...batch.keys()] })
  if (error) return
  const counts = new Map(((data ?? []) as { event_id: string; comments: number }[]).map((row) => [row.event_id, Number(row.comments)]))
  batch.forEach((listeners, id) => listeners.forEach((listener) => listener(counts.get(id) ?? 0)))
}
export function commentsFor(id: string, listener: (count: number) => void) {
  if (!supabase) return
  waiting.set(id, [...(waiting.get(id) ?? []), listener])
  if (!timer) timer = window.setTimeout((): void => { void ask() }, 60)
}

export type Notice = { id: string; event_id: string; event_title: string; event_type: string; actor_name: string; actor_photo: string | null; actor_gender: string | null; body: string; is_read: boolean; created_at: string; unread: number }
export const NOTICES_CHANGED = 'sila:notices'
export async function loadNotices(): Promise<Notice[]> {
  const { data, error } = await supabase!.rpc('list_my_notifications_v1', { p_limit: 30 })
  if (error) throw error
  return (data ?? []) as Notice[]
}
export async function readNotices(eventId: string | null) {
  const { error } = await supabase!.rpc('read_my_notifications_v1', { p_event_id: eventId })
  if (!error) window.dispatchEvent(new Event(NOTICES_CHANGED))
}

const relative = typeof Intl.RelativeTimeFormat === 'function' ? new Intl.RelativeTimeFormat('ar-u-nu-latn', { numeric: 'auto' }) : null
export function ago(value: string): string {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000)
  if (minutes < 1) return 'الآن'
  if (relative && minutes < 60) return relative.format(-minutes, 'minute')
  if (relative && minutes < 1440) return relative.format(-Math.round(minutes / 60), 'hour')
  if (relative && minutes < 10080) return relative.format(-Math.round(minutes / 1440), 'day')
  return new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value))
}
