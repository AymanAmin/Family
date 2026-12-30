import { useEffect, useState } from 'react'
import { arabicCount } from '../lib/arabicText'
import { commentsFor, openStory } from '../lib/comments'

export default function CommentCount({ eventId }: { eventId: string }) {
  const [count, setCount] = useState(0)
  useEffect(() => { let current = true; commentsFor(eventId, (value) => { if (current) setCount(value) }); return () => { current = false } }, [eventId])
  return <button className="story-comments" type="button" onClick={() => openStory(eventId)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" /></svg>{count ? arabicCount(count, { one: 'تعليق واحد', two: 'تعليقان', few: 'تعليقات', many: 'تعليقًا' }) : 'علّق'}</button>
}
