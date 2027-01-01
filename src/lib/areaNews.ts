import { shown, withEdits } from './pending'
import type { Story } from '../components/NewsStory'
import { uploadPictures } from './memories'
import { supabase } from './supabase'

/** News about the area itself. Never mixed with the families' occasions. */
export const AREA = 'community'
export const AREA_PHOTOS_MAX = 6
export const AREA_PAGE = 8

export async function loadAreaNews(offset: number, size = AREA_PAGE): Promise<{ rows: Story[]; more: boolean }> {
  const { data, error } = await supabase!.from('events')
    .select('id,event_type,title,description,event_date,location_name,family_id,created_by,photo_paths')
    .eq('event_type', AREA).or(shown())
    .order('event_date', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).order('id').range(offset, offset + size)
  if (error) throw error
  const rows = ((data ?? []) as (Omit<Story, 'family_name' | 'people' | 'photos'> & { photo_paths: string[] | null })[]).map((row): Story => ({ ...row, family_name: null, people: [], photos: row.photo_paths ?? [] })).map((row) => withEdits('events', row))
  return { rows: rows.slice(0, size), more: rows.length > size }
}

export async function sendAreaNews(news: { title: string; text: string; date: string; place: string; photos: Blob[] }) {
  const { data: session } = await supabase!.auth.getSession()
  const userId = session.session?.user.id
  if (!userId) throw new Error('signed out')
  const photos = await uploadPictures(userId, news.photos)
  const { error } = await supabase!.rpc('create_area_news_v1', { p_title: news.title, p_text: news.text, p_event_date: news.date || null, p_place: news.place || null, p_photo_paths: photos.length ? photos : null })
  if (error) throw error
}
