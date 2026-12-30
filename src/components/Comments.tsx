import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { AFTER_LOGIN, addComment, ago, COMMENTS_PAGE, loadComments, readNotices, removeComment, STORY, type Comment } from '../lib/comments'
import { dropOverlay } from '../lib/overlayPage'
import { openReport } from '../lib/reports'
import Face from './Face'

const DRAFT = 'sila:comment-draft:'

function openPerson(id: string) {
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = `/person/${id}`
  window.location.assign(url.toString())
}

export default function Comments({ eventId, grief, user }: { eventId: string; grief: boolean; user: { id: string; admin: boolean } | null }) {
  const [rows, setRows] = useState<Comment[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [text, setText] = useState(() => { try { return sessionStorage.getItem(DRAFT + eventId) ?? '' } catch { return '' } })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sure, setSure] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  const foot = useRef<HTMLDivElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const total = rows?.[0]?.total ? Number(rows[0].total) : rows?.length ?? 0

  const load = useCallback(async () => {
    setFailed(false)
    try { setRows(await loadComments(eventId, null)) } catch (failure) { console.error('comments not loaded', failure); setFailed(true) }
  }, [eventId])
  useEffect(() => { void load() }, [load, user?.id])
  useEffect(() => { if (user) void readNotices(eventId) }, [eventId, user])
  useEffect(() => { try { if (text) sessionStorage.setItem(DRAFT + eventId, text); else sessionStorage.removeItem(DRAFT + eventId) } catch { /* only a convenience */ } }, [eventId, text])
  useEffect(() => {
    const field = box.current
    if (!field) return
    field.style.setProperty('--box', '50px')
    field.style.setProperty('--box', `${Math.min(Math.max(field.scrollHeight + 2, 50), 150)}px`)
  }, [text, user])

  // The phone's keyboard covers the bottom of the page, so the writing box rides on top of it.
  useEffect(() => {
    const view = window.visualViewport
    if (!view) return
    const ride = () => foot.current?.style.setProperty('--keyboard', `${Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop))}px`)
    ride()
    view.addEventListener('resize', ride)
    view.addEventListener('scroll', ride)
    return () => { view.removeEventListener('resize', ride); view.removeEventListener('scroll', ride) }
  }, [])

  useEffect(() => {
    const away = (event: Event) => document.querySelectorAll<HTMLDetailsElement>('.comment-menu[open]').forEach((menu) => { if (!menu.contains(event.target as Node)) menu.open = false })
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [])

  async function more() {
    if (!rows?.length) return
    try {
      const next = await loadComments(eventId, rows[rows.length - 1].created_at)
      setRows([...rows, ...next.filter((row) => !rows.some((item) => item.id === row.id))])
    } catch (failure) { console.error('comments not loaded', failure); setError('تعذر تحميل الباقي. حاول مرة أخرى.') }
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || !text.trim()) return
    setBusy(true)
    setError('')
    try { await addComment(eventId, text.trim()); setText(''); await load(); window.setTimeout(() => end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }), 80) } catch (failure) {
      const reason = String((failure as { message?: string })?.message)
      console.error('comment not saved', failure)
      if (reason.includes('SAME_COMMENT')) { setText(''); await load() }
      else setError(reason.includes('TOO_MANY') ? 'كتبت تعليقات كثيرة. خذ راحة قصيرة ثم أكمل.' : 'تعذر إرسال التعليق. تأكد من الاتصال وحاول مرة أخرى.')
    }
    setBusy(false)
  }
  async function remove(id: string) {
    if (sure !== id) { setSure(id); return }
    setSure('')
    try { await removeComment(id); await load() } catch (failure) { console.error('comment not removed', failure); setError('تعذر حذف التعليق. حاول مرة أخرى.') }
  }
  function signIn() {
    try { sessionStorage.setItem(AFTER_LOGIN, eventId) } catch { /* they can open the news again */ }
    dropOverlay(STORY)
    ;[...document.querySelectorAll<HTMLButtonElement>('.mobile-bottom-nav button, .desktop-nav button')].find((button) => button.textContent?.includes('الرئيسية'))?.click()
    window.setTimeout(() => document.getElementById('auth-panel')?.scrollIntoView({ behavior: 'smooth' }), 400)
  }

  const older = Boolean(rows && rows.length < total && rows.length >= COMMENTS_PAGE)
  return <>
    <section className="comments" aria-label="التعليقات">
      <h2>التعليقات{total > 0 && <span>{total}</span>}</h2>
      {failed && !rows ? <div className="comments-empty"><p>تعذر تحميل التعليقات.</p><button type="button" onClick={() => void load()}>حاول مرة أخرى</button></div>
        : !rows ? <div className="directory-person-list arch-skeleton" aria-label="جارٍ تحميل التعليقات"><span /><span /></div>
          : !rows.length ? <p className="comments-empty">{grief ? 'لا تعازي مكتوبة بعد.' : 'لا تعليقات بعد. كن أول من يكتب.'}</p>
            : <>{older && <button className="comments-older" type="button" onClick={() => void more()}>تعليقات أقدم</button>}
              <ul>{[...rows].reverse().map((row) => <li key={row.id}>
                <Face gender={row.author_gender} name={row.author_name} photo={row.author_photo} />
                <div className="comment-who">{row.author_person_id ? <button type="button" onClick={() => openPerson(row.author_person_id!)}>{row.author_name}</button> : <b>{row.author_name}</b>}<time dateTime={row.created_at}>{ago(row.created_at)}</time></div>
                <details className="story-menu comment-menu" onToggle={(event) => { if (!event.currentTarget.open) setSure('') }}><summary aria-label={`خيارات تعليق ${row.author_name}`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg></summary><div>
                  {!row.is_mine && <button type="button" onClick={(event) => { event.currentTarget.closest('details')!.open = false; openReport({ kind: 'comment', id: row.id, title: `تعليق ${row.author_name}` }) }}>أبلغ عن التعليق</button>}
                  {(row.is_mine || user?.admin) && <button type="button" className="is-danger" onClick={() => void remove(row.id)}>{sure === row.id ? 'اضغط مرة ثانية للتأكيد' : 'حذف التعليق'}</button>}
                </div></details>
                <p dir="auto">{row.body}</p>
              </li>)}</ul></>}
      <div ref={end} />
    </section>
    <div ref={foot} className="comments-foot">
      {error && <div className="context-sheet-error" role="alert">{error}</div>}
      {user ? <form onSubmit={submit}>
        <textarea ref={box} rows={1} maxLength={600} value={text} aria-label="تعليقك" placeholder={grief ? 'اكتب كلمة عزاء أو دعاء' : 'اكتب تعليقك'} onChange={(event) => { setText(event.target.value); setError('') }} />
        <button type="submit" aria-label={busy ? 'جارٍ الإرسال' : 'أرسل التعليق'} disabled={busy || !text.trim()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 4 3 11l7 3 3 7z" /></svg></button>
      </form> : <button className="comments-login" type="button" onClick={signIn}>سجّل الدخول لتكتب تعليقًا</button>}
    </div>
  </>
}
