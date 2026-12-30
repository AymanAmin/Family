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
  const total = rows?.[0]?.total ? Number(rows[0].total) : rows?.length ?? 0

  const load = useCallback(async () => {
    setFailed(false)
    try { setRows(await loadComments(eventId, null)) } catch (failure) { console.error('comments not loaded', failure); setFailed(true) }
  }, [eventId])
  useEffect(() => { void load() }, [load, user?.id])
  useEffect(() => { if (user) void readNotices(eventId) }, [eventId, user])
  useEffect(() => { try { if (text) sessionStorage.setItem(DRAFT + eventId, text); else sessionStorage.removeItem(DRAFT + eventId) } catch { /* only a convenience */ } }, [eventId, text])
  useEffect(() => { if (box.current) { box.current.style.height = 'auto'; box.current.style.height = `${Math.min(box.current.scrollHeight + 2, 220)}px` } }, [text])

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
    try { await addComment(eventId, text.trim()); setText(''); await load() } catch (failure) {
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

  return <section className="comments" aria-label="التعليقات">
    <h2>التعليقات{total > 0 && <span>{total}</span>}</h2>
    {user ? <form onSubmit={submit}>
      <textarea ref={box} rows={2} maxLength={600} value={text} aria-label="تعليقك" placeholder={grief ? 'اكتب كلمة عزاء أو دعاء' : 'اكتب تعليقك'} onChange={(event) => { setText(event.target.value); setError('') }} />
      <button className="primary" type="submit" disabled={busy || !text.trim()}>{busy ? 'جارٍ الإرسال…' : 'أرسل'}</button>
    </form> : <button className="comments-login" type="button" onClick={signIn}>سجّل الدخول لتكتب تعليقًا</button>}
    {error && <div className="context-sheet-error" role="alert">{error}</div>}
    {failed && !rows ? <div className="comments-empty"><p>تعذر تحميل التعليقات.</p><button type="button" onClick={() => void load()}>حاول مرة أخرى</button></div>
      : !rows ? <div className="directory-person-list arch-skeleton" aria-label="جارٍ تحميل التعليقات"><span /><span /></div>
        : !rows.length ? <p className="comments-empty">{grief ? 'لا تعازي مكتوبة بعد.' : 'لا تعليقات بعد. كن أول من يكتب.'}</p>
          : <ul>{rows.map((row) => <li key={row.id}>
            <Face gender={row.author_gender} name={row.author_name} photo={row.author_photo} />
            <div>
              <p className="comment-who">{row.author_person_id ? <button type="button" onClick={() => openPerson(row.author_person_id!)}>{row.author_name}</button> : <b>{row.author_name}</b>}<time dateTime={row.created_at}>{ago(row.created_at)}</time></p>
              <p className="comment-text" dir="auto">{row.body}</p>
              <div className="comment-tools">{(row.is_mine || user?.admin) && <button type="button" className={sure === row.id ? 'is-sure' : ''} onClick={() => void remove(row.id)}>{sure === row.id ? 'اضغط مرة أخرى للحذف' : 'حذف'}</button>}{!row.is_mine && <button type="button" onClick={() => openReport({ kind: 'comment', id: row.id, title: `تعليق ${row.author_name}` })}>إبلاغ</button>}</div>
            </div>
          </li>)}</ul>}
    {rows && rows.length < total && rows.length >= COMMENTS_PAGE && <button className="gazette-more" type="button" onClick={() => void more()}>تعليقات أقدم</button>}
  </section>
}
