import { useEffect, useRef, useState } from 'react'
import { loadRecording } from '../lib/memories'
import { supabase } from '../lib/supabase'
import MemoryPhotos from './MemoryPhotos'

/** Plays one recording. Nothing is downloaded until someone asks to hear it. */
export function RecordingPlayer({ path }: { path: string }) {
  const [url, setUrl] = useState('')
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle')
  const held = useRef('')
  useEffect(() => () => { if (held.current) URL.revokeObjectURL(held.current) }, [])

  async function open() {
    setState('loading')
    try { held.current = await loadRecording(path); setUrl(held.current); setState('idle') } catch (error) { console.error('recording not loaded', error); setState('failed') }
  }
  if (url) return <audio className="memory-audio" src={url} controls autoPlay />
  return <button className="memory-listen" type="button" disabled={state === 'loading'} onClick={() => void open()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.500v13l10.500-6.500z" /></svg>{state === 'loading' ? 'جارٍ التحميل…' : state === 'failed' ? 'تعذر التحميل، حاول مرة أخرى' : 'اسمع التسجيل'}</button>
}

/** For reviewers, who must hear and see a memory before approving it. */
export default function MemoryRecording({ eventId }: { eventId: string }) {
  const [files, setFiles] = useState<{ audio_path: string | null; photo_paths: string[] | null } | null>(null)
  useEffect(() => {
    let current = true
    void supabase!.from('events').select('audio_path,photo_paths').eq('id', eventId).maybeSingle().then(({ data }) => { if (current) setFiles(data as typeof files) })
    return () => { current = false }
  }, [eventId])
  return files ? <><MemoryPhotos paths={files.photo_paths ?? []} title="صورة مع الذكرى" />{files.audio_path && <RecordingPlayer path={files.audio_path} />}</> : null
}
