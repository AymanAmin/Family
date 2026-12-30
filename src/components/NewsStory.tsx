import RecordEditButton from './RecordEditButton'
import EventShareButton from './EventShareButton'
import EventScene from './EventScene'
import Reaction from './Reaction'
import CommentCount from './CommentCount'
import { openStory } from '../lib/comments'
import ReportButton from './ReportButton'
import { HeritageIcon } from './Heritage'
import { eventIcon } from '../lib/heritage'
import { eventBlessing, eventGlyphLabel } from '../lib/eventTypes'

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
}

type Props = {
  story: Story
  variant: 'lead' | 'story' | 'brief'
  sessionUserId?: string | null
  isAdmin: boolean
  onOpenPerson: (id: string) => void
  /** Already on the page of its own. */
  page?: boolean
  onSaved: () => void | Promise<void>
}

export function storyDate(value: string | null): string {
  if (!value) return ''
  return new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value))
}

export default function NewsStory({ story, variant, sessionUserId, isAdmin, onOpenPerson, page, onSaved }: Props) {
  const kicker = <span className="story-kicker"><HeritageIcon name={eventIcon(story.event_type)} /><b>{eventGlyphLabel(story.event_type)}</b><time>{storyDate(story.event_date)}</time></span>

  if (variant === 'brief') {
    return <button className={`story story-brief tone-${story.event_type}`} type="button" onClick={() => openStory(story.id)}>
      {kicker}
      <strong className="story-title">{story.title}</strong>
    </button>
  }

  const blessing = eventBlessing(story.event_type, story.description)
  const place = story.location_name || story.family_name
  return (
    <article className={`story story-${variant} tone-${story.event_type}`}>
      <div className="story-picture"><EventScene type={story.event_type} /></div>
      <div className="story-body">
        {kicker}
        {page ? <h1 className="story-title">{story.title}</h1> : <h3 className="story-title"><button type="button" onClick={() => openStory(story.id)}>{story.title}</button></h3>}
        {story.description && <p className="story-text">{story.description}</p>}
        {blessing && <p className="story-blessing">{blessing}</p>}
        {place && <p className="story-place">{place}</p>}
        {story.people.length > 0 && <p className="story-people">{story.people.map((person) => <button key={person.id || person.name} type="button" onClick={() => person.id && onOpenPerson(person.id)}>{person.name}</button>)}</p>}
        <div className="story-answer"><Reaction eventId={story.id} type={story.event_type} />{!page && <CommentCount eventId={story.id} />}</div>
        <div className="story-actions">
          <EventShareButton event={{ id: story.id, event_type: story.event_type, title: story.title, description: story.description, event_date: story.event_date, location_name: story.location_name, family_name: story.family_name, people: story.people.map((person) => person.name) }} />
          <RecordEditButton
            entityType="events"
            recordId={story.id}
            createdBy={story.created_by}
            sessionUserId={sessionUserId}
            isAdmin={isAdmin}
            initialData={{ event_type: story.event_type, title: story.title, family_id: story.family_id, event_date: story.event_date, location_name: story.location_name, description: story.description }}
            onSaved={onSaved}
          />
        </div>
        {page && <ReportButton kind="event" id={story.id} title={story.title} />}
      </div>
    </article>
  )
}
