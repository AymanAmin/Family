import { usePending } from '../lib/pending'
import EventShareButton from './EventShareButton'
import EventScene from './EventScene'
import Reaction from './Reaction'
import { CoverPhoto } from './MemoryPhotos'
import CommentCount from './CommentCount'
import ViewCount from './ViewCount'
import { openStory } from '../lib/comments'
import { HeritageIcon } from './Heritage'
import { eventIcon } from '../lib/heritage'
import { eventGlyphLabel } from '../lib/eventTypes'

export type StoryPerson = { id: string; name: string }

export type Story = {
  id: string
  event_type: string
  title: string
  description: string | null
  event_date: string | null
  location_name: string | null
  family_id: string | null
  family_name: string | null
  created_by: string
  people: StoryPerson[]
  photos?: string[]
}

type Props = {
  story: Story
  variant: 'lead' | 'story' | 'brief'
}

export function storyDate(value: string | null): string {
  if (!value) return ''
  return new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value))
}

export default function NewsStory({ story, variant }: Props) {
  const hidden = usePending().events.includes(story.id)
  const kicker = <span className="story-kicker"><HeritageIcon name={eventIcon(story.event_type)} /><b>{eventGlyphLabel(story.event_type)}</b><time>{storyDate(story.event_date)}</time>{hidden ? <em className="pending-tag">قيد المراجعة</em> : <ViewCount eventId={story.id} />}</span>

  if (variant === 'brief') {
    return <button className={`story story-brief tone-${story.event_type}`} type="button" onClick={() => openStory(story.id)}>
      {kicker}
      <strong className="story-title">{story.title}</strong>
    </button>
  }

  const place = story.location_name || story.family_name
  // Only what makes someone open it. Blessings and the people's names are on the page of its own.
  return (
    <article className={`story story-${variant} tone-${story.event_type}`}>
      <div className="story-body">
        {kicker}
        <h3 className="story-title"><button type="button" onClick={() => openStory(story.id)}>{story.title}</button></h3>
        {story.description ? <p className="story-text">{story.description}</p> : place && <p className="story-text">{place}</p>}
      </div>
      {/* The title is the same link for keyboards and screen readers. */}
      <button className="story-picture" type="button" tabIndex={-1} aria-hidden="true" onClick={() => openStory(story.id)}>{story.photos?.length ? <CoverPhoto path={story.photos[0]} /> : <EventScene type={story.event_type} />}</button>
      {!hidden && <div className="story-bar">
        <Reaction eventId={story.id} type={story.event_type} />
        <CommentCount eventId={story.id} />
        <EventShareButton event={{ id: story.id, event_type: story.event_type, title: story.title, description: story.description, event_date: story.event_date, location_name: story.location_name, family_name: story.family_name, people: story.people, photos: story.photos }} />
      </div>}
    </article>
  )
}
