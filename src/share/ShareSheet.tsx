import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { HeritageIcon } from '../components/Heritage'

export type ShareRequest = {
  title: string
  /** Message sent with the picture, without the link. */
  text: string
  url: string
  fileName: string
  /** Designs to choose from, first one shown. */
  styles?: { id: string; label: string }[]
  render: (style?: string) => Promise<Blob>
}

let listener: ((request: ShareRequest) => void) | null = null

/** Opens the one share window used by every share button. */
export function openShare(request: ShareRequest) { listener?.(request) }

const SECRET_KEYS = ['access_token', 'refresh_token', 'provider_token', 'provider_refresh_token', 'code']

/** Current address without sign-in leftovers. */
export function cleanUrl(hash?: string, params: Record<string, string> = {}) {
  const url = new URL(window.location.href)
  if (hash !== undefined) { url.search = ''; url.hash = hash }
  SECRET_KEYS.forEach((key) => url.searchParams.delete(key))
  if (url.hash && !url.hash.startsWith('#/')) url.hash = '#/home'
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value))
  // Lets the visit report tell shared links apart.
  url.searchParams.set('from', 'share')
  return url.toString()
}

const fileNameOf = (value: string) => `${value.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 70) || 'صلة-القرابة'}.png`

type Picture = { blob: Blob; url: string }

export default function ShareSheet() {
  const [request, setRequest] = useState<ShareRequest | null>(null)
  const [picture, setPicture] = useState<Picture | null>(null)
  const [message, setMessage] = useState('')
  const [style, setStyle] = useState<string>()
  const dialogRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    listener = (next) => { setPicture(null); setMessage(''); setStyle(next.styles?.[0]?.id); setRequest(next) }
    return () => { listener = null }
  }, [])

  useEffect(() => {
    if (!request) return
    const opener = document.activeElement
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); setRequest(null); return }
      if (event.key !== 'Tab') return
      const buttons = [...(dialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
      const first = buttons[0]
      const last = buttons[buttons.length - 1]
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.body.style.overflow = overflow
      document.removeEventListener('keydown', onKey, true)
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true })
    }
  }, [request])

  useEffect(() => {
    if (!request) return
    let active = true
    let objectUrl = ''
    setPicture(null)
    setMessage('')
    request.render(style).then((blob) => {
      if (!active) return
      objectUrl = URL.createObjectURL(blob)
      setPicture({ blob, url: objectUrl })
    }).catch((error: unknown) => {
      console.error('share image failed', error)
      if (active) setMessage(error instanceof Error && /[\u0600-\u06ff]/.test(error.message) ? error.message : 'تعذر تجهيز الصورة الآن. أغلق النافذة وحاول مرة أخرى.')
    })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [request, style])

  if (!request) return null
  const { title, text, url } = request
  const fileName = fileNameOf(request.fileName)
  const fullText = `${text}\n${url}`

  function save() {
    if (!picture) return
    const link = document.createElement('a')
    link.href = picture.url
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    link.remove()
    setMessage('حُفظت الصورة في جهازك.')
  }

  async function share() {
    if (!picture) return
    const file = new File([picture.blob], fileName, { type: 'image/png' })
    if (!navigator.share || !navigator.canShare?.({ files: [file] })) {
      save()
      setMessage('هذا المتصفح لا يرسل الصور مباشرة، فحفظناها في جهازك لترسلها بنفسك.')
      return
    }
    try {
      await navigator.share({ title, text: fullText, files: [file] })
      setRequest(null)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      setMessage('تعذر فتح المشاركة. احفظ الصورة ثم أرسلها من الاستوديو.')
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setMessage('نُسخ الرابط.')
    } catch {
      setMessage(url)
    }
  }

  return createPortal(
    <div className="share-sheet-layer" onClick={(event) => { if (event.target === event.currentTarget) setRequest(null) }}>
      <section className="share-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={dialogRef}>
        <header><h2>{title}</h2><button className="share-sheet-close" type="button" onClick={() => setRequest(null)} aria-label="إغلاق">×</button></header>
        <div className="share-sheet-picture" aria-busy={!picture && !message}>
          {picture ? <img src={picture.url} alt={title} /> : !message && <p><HeritageIcon name="home" />نرسم الصورة…</p>}
        </div>
        {request.styles && request.styles.length > 1 && <div className="share-sheet-styles" role="group" aria-label="شكل البطاقة">{request.styles.map((item) => <button key={item.id} type="button" aria-pressed={style === item.id} onClick={() => setStyle(item.id)}>{item.label}</button>)}</div>}
        {message && <p className="share-sheet-message" role="status">{message}</p>}
        <footer>
          <button className="share-sheet-main" type="button" disabled={!picture} onClick={() => void share()}><HeritageIcon name="share" />إرسال الصورة</button>
          <button type="button" disabled={!picture} onClick={save}>حفظ الصورة</button>
          <button type="button" onClick={() => void copy()}>نسخ الرابط</button>
        </footer>
      </section>
    </div>,
    document.body,
  )
}
