import { supabase } from './supabase'

export type Memory = { id: string; title: string; text: string | null; place: string | null; audio: string | null; createdAt: string; people: { id: string; name: string }[] }
const PAGE = 10

export async function loadMemories(offset: number): Promise<{ rows: Memory[]; more: boolean }> {
  const { data, error } = await supabase!.from('events')
    .select('id,title,description,location_name,audio_path,created_at,event_people(people(id,full_name))')
    .eq('event_type', 'memory').eq('status', 'approved').order('created_at', { ascending: false }).order('id').range(offset, offset + PAGE)
  if (error) throw error
  type Row = { id: string; title: string; description: string | null; location_name: string | null; audio_path: string | null; created_at: string; event_people: { people: { id: string; full_name: string } | { id: string; full_name: string }[] | null }[] | null }
  const rows = ((data ?? []) as unknown as Row[]).map((row) => ({
    id: row.id, title: row.title, text: row.description, place: row.location_name, audio: row.audio_path, createdAt: row.created_at,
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

export type Recording = { blob: Blob; extension: 'webm' | 'm4a' | 'ogg' }

export async function sendMemory(memory: { title: string; text: string; personId: string | null; place: string; recording: Recording | null }) {
  const { data: session } = await supabase!.auth.getSession()
  const userId = session.session?.user.id
  if (!userId) throw new Error('signed out')
  let path: string | null = null
  if (memory.recording) {
    path = `${userId}/${window.crypto.randomUUID()}.${memory.recording.extension}`
    const { error } = await supabase!.storage.from('memory-audio').upload(path, memory.recording.blob, { contentType: memory.recording.blob.type })
    if (error) throw error
  }
  const { error } = await supabase!.rpc('create_memory_v1', { p_title: memory.title, p_text: memory.text || null, p_person_id: memory.personId, p_place: memory.place || null, p_audio_path: path })
  if (error) throw error
}
