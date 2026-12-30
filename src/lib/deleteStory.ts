import { STORY } from './comments'
import { closeOverlay } from './overlayPage'
import { supabase } from './supabase'

/** Files first: the database refuses to delete the news while one of them is still stored. Safe to repeat. */
export async function deleteStory(id: string) {
  const { data, error } = await supabase!.from('events').select('photo_paths,audio_path').eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) return
  const files = data as { photo_paths: string[] | null; audio_path: string | null }
  if (files.photo_paths?.length) {
    const { error: failure } = await supabase!.storage.from('memory-photos').remove(files.photo_paths)
    if (failure) throw failure
  }
  if (files.audio_path) {
    const { error: failure } = await supabase!.storage.from('memory-audio').remove([files.audio_path])
    if (failure) throw failure
  }
  const { error: failure } = await supabase!.rpc('delete_event_v1', { p_event_id: id })
  if (failure) throw failure
}

/** Several screens keep the news in memory, so they are read again rather than patched one by one. */
export function leaveDeletedStory() {
  const again = () => window.location.reload()
  if (window.history.state?.__silaOverlay === STORY) window.addEventListener('popstate', () => window.setTimeout(again, 0), { once: true })
  else window.setTimeout(again, 0)
  closeOverlay(STORY)
}
