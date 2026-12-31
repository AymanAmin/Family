import { openShare, cleanUrl } from '../share/ShareSheet'
import { eventBlessing, eventGlyphLabel } from '../lib/eventTypes'
import { inviteStyles } from '../share/styles'
import type { EventShare } from '../share/cards'
import { HeritageIcon } from './Heritage'

export default function EventShareButton({ event }: { event: EventShare }) {
  function share() {
    openShare({
      title: event.title,
      text: [`${eventGlyphLabel(event.event_type)}: ${event.title}`, event.location_name, eventBlessing(event.event_type, event.description ?? null)].filter(Boolean).join('\n'),
      url: cleanUrl('#/news', { story: event.id }),
      fileName: event.title,
      styles: inviteStyles(event.event_type),
      render: async (style) => (await import('../share/cards')).eventCard(event, style),
    })
  }
  return (
    <div className="event-share-wrap">
      <button className="event-share-button" type="button" onClick={share}><HeritageIcon name="share" /><b>مشاركة</b></button>
    </div>
  )
}
