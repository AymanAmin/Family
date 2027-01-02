import { useCallback, useEffect, useState } from 'react'
import { ago, loadNotices, NOTICES_CHANGED, openStory, readNotices, type Notice } from '../lib/comments'
import { arabicCount } from '../lib/arabicText'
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
    const refresh = () => { if (!document.hidden) void load() }
    refresh()
    const timer = window.setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener(NOTICES_CHANGED, refresh)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); window.removeEventListener(NOTICES_CHANGED, refresh) }
  }, [load, userId])
  return { rows, unread: rows.length ? Number(rows[0].unread) : 0, reload: load }
}

/** One line per news item: its latest comment, and how many more came with it. */
function byStory(rows: Notice[]) {
  const stories = new Map<string, { latest: Notice; more: number }>()
  rows.forEach((row) => {
    const story = stories.get(row.event_id)
    if (story) story.more += 1
    else stories.set(row.event_id, { latest: row, more: 0 })
  })
  return [...stories.values()]
}

function NoticeRows({ rows, onOpen }: { rows: Notice[]; onOpen: () => void }) {
  return <ul>{byStory(rows).map(({ latest: row, more }) => <li key={row.id}><button className={row.is_read ? '' : 'is-new'} type="button" onClick={() => { onOpen(); openStory(row.event_id) }}>
    <Face gender={row.actor_gender} name={row.actor_name} photo={row.actor_photo} />
    <span><b>{row.actor_name}</b> علّق على «{row.event_title}»<em dir="auto">{row.body}</em><time dateTime={row.created_at}>{ago(row.created_at)}{more > 0 && ` · و${arabicCount(more, { one: 'تعليق آخر', two: 'تعليقان آخران', few: 'تعليقات أخرى', many: 'تعليقًا آخر' })}`}</time></span>
  </button></li>)}</ul>
}

/** Opening a news item marks its notifications read, so they leave the list; they stay reachable under «الإشعارات السابقة». */
export default function NoticeList({ rows, unread, onOpen }: { rows: Notice[]; unread: number; onOpen: () => void }) {
  const [showEarlier, setShowEarlier] = useState(false)
  const fresh = rows.filter((row) => !row.is_read)
  const earlier = rows.filter((row) => row.is_read)
  return <section className="notices" aria-label="إشعاراتك">
    {!rows.length && <p className="notices-empty">لا إشعارات بعد. يصلك هنا كل تعليق على خبر يخصك أو نشرته.</p>}
    {rows.length > 0 && !fresh.length && <p className="notices-empty">لا إشعارات جديدة.</p>}
    {unread > 0 && <button className="notices-read" type="button" onClick={() => void readNotices(null)}>اعتبر الكل مقروءًا</button>}
    {fresh.length > 0 && <NoticeRows rows={fresh} onOpen={onOpen} />}
    {earlier.length > 0 && <button className="notices-read" type="button" aria-expanded={showEarlier} onClick={() => setShowEarlier((value) => !value)}>{showEarlier ? 'إخفاء الإشعارات السابقة' : 'الإشعارات السابقة'}</button>}
    {showEarlier && earlier.length > 0 && <NoticeRows rows={earlier} onOpen={onOpen} />}
  </section>
}
