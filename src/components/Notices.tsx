import { useCallback, useEffect, useState } from 'react'
import { ago, loadNotices, NOTICES_CHANGED, openStory, readNotices, type Notice } from '../lib/comments'
import Face from './Face'

/** Notifications inside the app. They work even where the phone allows none. */
export function useNotices(userId: string | undefined) {
  const [rows, setRows] = useState<Notice[]>([])
  const load = useCallback(async () => {
    if (!userId || document.visibilityState === 'hidden') return
    try { setRows(await loadNotices()) } catch (error) { console.warn('notifications not loaded', error) }
  }, [userId])
  useEffect(() => {
    if (!userId) { setRows([]); return }
    const refresh = () => { void load() }
    refresh()
    const timer = window.setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener(NOTICES_CHANGED, refresh)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); window.removeEventListener(NOTICES_CHANGED, refresh) }
  }, [load, userId])
  return { rows, unread: rows.length ? Number(rows[0].unread) : 0, reload: load }
}

export default function NoticeList({ rows, unread, onOpen }: { rows: Notice[]; unread: number; onOpen: () => void }) {
  return <section className="notices" aria-label="إشعاراتك">
    {!rows.length ? <p className="notices-empty">لا إشعارات بعد. يصلك هنا كل تعليق على خبر يخصك أو نشرته.</p> : <>
      {unread > 0 && <button className="notices-read" type="button" onClick={() => void readNotices(null)}>اعتبر الكل مقروءًا</button>}
      <ul>{rows.map((row) => <li key={row.id}><button className={row.is_read ? '' : 'is-new'} type="button" onClick={() => { onOpen(); openStory(row.event_id) }}>
        <Face gender={row.actor_gender} name={row.actor_name} photo={row.actor_photo} />
        <span><b>{row.actor_name}</b> علّق على «{row.event_title}»<em dir="auto">{row.body}</em><time dateTime={row.created_at}>{ago(row.created_at)}{!row.is_read && ' · جديد'}</time></span>
      </button></li>)}</ul></>}
  </section>
}
