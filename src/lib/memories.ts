import { shown } from './pending'
import { supabase } from './supabase'

export type Memory = { id: string; title: string; text: string | null; place: string | null; audio: string | null; photos: string[]; createdAt: string; people: { id: string; name: string }[] }
const PAGE = 10

export async function loadMemories(offset: number): Promise<{ rows: Memory[]; more: boolean }> {
  const { data, error } = await supabase!.from('events')
    .select('id,title,description,location_name,audio_path,photo_paths,created_at,event_people(people(id,full_name))')
    .eq('event_type', 'memory').or(shown()).order('created_at', { ascending: false }).order('id').range(offset, offset + PAGE)
  if (error) throw error
  type Row = { id: string; title: string; description: string | null; location_name: string | null; audio_path: string | null; photo_paths: string[] | null; created_at: string; event_people: { people: { id: string; full_name: string } | { id: string; full_name: string }[] | null }[] | null }
  const rows = ((data ?? []) as unknown as Row[]).map((row) => ({
    id: row.id, title: row.title, text: row.description, place: row.location_name, audio: row.audio_path, photos: row.photo_paths ?? [], createdAt: row.created_at,
    people: (row.event_people ?? []).map((item) => Array.isArray(item.people) ? item.people[0] : item.people).filter((person): person is { id: string; full_name: string } => Boolean(person)).map((person) => ({ id: person.id, name: person.full_name })),
  }))
  return { rows: rows.slice(0, PAGE), more: rows.length > PAGE }
}

/** The recording is private, so it is fetched with the reader's own rights instead of linked. */
export async function loadRecording(path: string): Promise<string> {
  const { data, error } = await supabase!.storage.from('memory-audio').download(path)
  if (error) throw error
  return URL.createObjectURL(data)
}

/** Private like the recordings. Kept for the visit, so scrolling back does not download it again. */
const pictures = new Map<string, Promise<string>>()
export function loadMemoryPhoto(path: string): Promise<string> {
  const held = pictures.get(path)
  if (held) return held
  const wanted = supabase!.storage.from('memory-photos').download(path).then(({ data, error }) => {
    if (error) { pictures.delete(path); throw error }
    return URL.createObjectURL(data)
  })
  pictures.set(path, wanted)
  return wanted
}

export const MEMORY_PHOTOS_MAX = 3
export type Recording = { blob: Blob; extension: 'webm' | 'm4a' | 'ogg' }

/** Private bucket: a picture can be seen by whoever can read the news or memory it belongs to. */
export const uploadPictures = (userId: string, blobs: Blob[]) => Promise.all(blobs.map(async (blob) => {
  const name = `${userId}/${window.crypto.randomUUID()}.webp`
  const { error } = await supabase!.storage.from('memory-photos').upload(name, blob, { contentType: blob.type, cacheControl: '31536000' })
  if (error) throw error
  return name
}))

export async function sendMemory(memory: { title: string; text: string; personId: string | null; place: string; recording: Recording | null; photos: Blob[] }) {
  const { data: session } = await supabase!.auth.getSession()
  const userId = session.session?.user.id
  if (!userId) throw new Error('signed out')
  let path: string | null = null
  if (memory.recording) {
    path = `${userId}/${window.crypto.randomUUID()}.${memory.recording.extension}`
    const { error } = await supabase!.storage.from('memory-audio').upload(path, memory.recording.blob, { contentType: memory.recording.blob.type })
    if (error) throw error
  }
  const photos = await uploadPictures(userId, memory.photos)
  const { error } = await supabase!.rpc('create_memory_v2', { p_title: memory.title, p_text: memory.text || null, p_person_id: memory.personId, p_place: memory.place || null, p_audio_path: path, p_photo_paths: photos.length ? photos : null })
  if (error) throw error
}
