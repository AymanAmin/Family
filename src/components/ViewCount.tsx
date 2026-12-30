import { useEffect, useState } from 'react'
import { arabicCount } from '../lib/arabicText'
import { watchViews } from '../lib/views'

const Eye = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z" /><circle cx="12" cy="12" r="3" /></svg>
const people = (views: number) => arabicCount(views, { one: 'شخص واحد', two: 'شخصان', few: 'أشخاص', many: 'شخصًا' })

/** On the page of the news, in words. */
export function SeenBy({ views }: { views: number }) {
  return views > 0 ? <span className="story-views"><Eye />شاهده {people(views)}</span> : null
}

/** In the lists: the eye and the number. */
export default function ViewCount({ eventId }: { eventId: string }) {
  const [views, setViews] = useState(0)
  useEffect(() => watchViews(eventId, setViews), [eventId])
  return views > 0 ? <span className="story-views" role="img" aria-label={`شاهده ${people(views)}`}><Eye />{views}</span> : null
}
