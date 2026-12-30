import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import { arabicCount } from '../lib/arabicText'
import { loadMemoryPhoto, MEMORY_PHOTOS_MAX } from '../lib/memories'
import { compressPersonPhoto, SCENE_PHOTO } from '../lib/personPhotoUpload'

/** The first picture of a story, for the small square in a list. */
export function CoverPhoto({ path }: { path: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => { let current = true; loadMemoryPhoto(path).then((next) => { if (current) setUrl(next) }).catch((error) => console.error('picture not loaded', error)); return () => { current = false } }, [path])
  return url ? <img src={url} alt="" /> : null
}

function Picture({ path, onOpen }: { path: string; onOpen: (url: string) => void }) {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  const place = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    let current = true
    // Fetched only when the reader comes near it, to spare the phone's data.
    const watch = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      watch.disconnect()
      loadMemoryPhoto(path).then((next) => { if (current) setUrl(next) }).catch((error) => { console.error('picture not loaded', error); if (current) setFailed(true) })
    }, { rootMargin: '300px' })
    if (place.current) watch.observe(place.current)
    return () => { current = false; watch.disconnect() }
  }, [path])
  return <button ref={place} type="button" disabled={!url} onClick={() => onOpen(url)} aria-label="كبّر الصورة">{url ? <img src={url} alt="" /> : <span>{failed ? 'تعذر تحميل الصورة' : ''}</span>}</button>
}

export default function MemoryPhotos({ paths, title }: { paths: string[]; title: string }) {
  const [open, setOpen] = useState('')
  useEffect(() => {
    if (!open) return
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen('') }
    window.addEventListener('keydown', key)
    return () => { document.body.style.overflow = overflow; window.removeEventListener('keydown', key) }
  }, [open])
  if (!paths.length) return null
  return <><div className={`memory-photos is-${paths.length}${paths.length % 2 ? ' is-odd' : ''}`}>{paths.map((path) => <Picture key={path} path={path} onOpen={setOpen} />)}</div>
    {open && createPortal(<div className="memory-photo-full" role="dialog" aria-modal="true" aria-label={title} onClick={() => setOpen('')}><img src={open} alt={title} /><button type="button" autoFocus onClick={() => setOpen('')}>إغلاق</button></div>, document.body)}</>
}

/** Chooses up to three pictures. Each is compressed on the phone before anything is sent. */
export function MemoryPhotoPicker({ value, onChange, max = MEMORY_PHOTOS_MAX }: { value: Blob[]; onChange: (photos: Blob[]) => void; max?: number }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [urls, setUrls] = useState<string[]>([])
  useEffect(() => {
    const made = value.map((blob) => URL.createObjectURL(blob))
    setUrls(made)
    return () => made.forEach((url) => URL.revokeObjectURL(url))
  }, [value])

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    if (!files.length) return
    const room = max - value.length
    setMessage(files.length > room ? `أخذنا أول ${arabicCount(room, { one: 'صورة', two: 'صورتين', few: 'صور', many: 'صورة' })} فقط.` : '')
    setBusy(true)
    const ready: Blob[] = []
    for (const file of files.slice(0, room)) {
      try { ready.push((await compressPersonPhoto(file, SCENE_PHOTO)).blob) } catch (error) { setMessage(error instanceof Error ? error.message : 'تعذر قراءة الصورة.') }
    }
    onChange([...value, ...ready])
    setBusy(false)
  }

  return <div className="memory-picker">
    {urls.length > 0 && <ul>{urls.map((url, index) => <li key={url}><img src={url} alt={`الصورة ${index + 1}`} /><button type="button" onClick={() => { setMessage(''); onChange(value.filter((_, at) => at !== index)) }} aria-label={`احذف الصورة ${index + 1}`}>×</button></li>)}</ul>}
    {value.length < max && <label className={busy ? 'is-busy' : ''}><input type="file" accept="image/*" multiple disabled={busy} onChange={(event) => void choose(event)} /><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.500h16v12H4zM4 15.500l4.500-4 4 3.500 3-2.500 4.500 3.500M15.500 10.200h.01" /></svg>{busy ? 'جارٍ تجهيز الصورة…' : value.length ? 'أضف صورة أخرى' : 'أضف صورة'}</label>}
    {message ? <p role="alert">{message}</p> : !value.length && !busy && <p>اختياري، حتى {max} صور. نصغّر حجمها قبل الإرسال.</p>}
  </div>
}
