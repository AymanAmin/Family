import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { deleteStory, leaveDeletedStory } from '../lib/deleteStory'

export default function DeleteStory({ id, title, photos, onClose }: { id: string; title: string; photos: number; onClose: () => void }) {
  const [state, setState] = useState<'asking' | 'busy' | 'gone'>('asking')
  const [error, setError] = useState('')
  const keep = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    keep.current?.focus()
    return () => { document.body.style.overflow = overflow }
  }, [])

  async function remove() {
    setState('busy')
    setError('')
    try { await deleteStory(id); setState('gone') } catch (failure) {
      console.error('story not deleted', failure)
      setError('لم يكتمل الحذف. تأكد من الاتصال وحاول مرة أخرى.')
      setState('asking')
    }
  }

  const pictures = photos === 0 ? '' : photos === 1 ? ' وصورته' : photos === 2 ? ' وصورتاه' : ` وصوره (${photos})`
  return createPortal(<div className="record-edit-overlay" role="presentation">
    <section className="record-edit-sheet quick-news delete-story" role="alertdialog" aria-modal="true" aria-labelledby="delete-story-title" aria-describedby="delete-story-words">
      <h2 id="delete-story-title">{state === 'gone' ? 'حُذف الخبر' : 'تحذف هذا الخبر نهائيًا؟'}</h2>
      <p className="report-about" id="delete-story-words"><b>{title}</b></p>
      {state === 'gone' ? <button className="primary" type="button" autoFocus onClick={leaveDeletedStory}>تم</button> : <>
        <p>يُحذف الخبر{pictures} وكل التعليقات عليه، ولا يمكن استرجاعها.</p>
        {error && <div className="context-sheet-error" role="alert">{error}</div>}
        <div><button ref={keep} type="button" disabled={state === 'busy'} onClick={onClose}>تراجع</button><button className="is-danger" type="button" disabled={state === 'busy'} onClick={() => void remove()}>{state === 'busy' ? 'جارٍ الحذف…' : 'احذف الخبر'}</button></div>
      </>}
    </section>
  </div>, document.body)
}
