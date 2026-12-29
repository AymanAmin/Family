import { openShare, cleanUrl } from '../share/ShareSheet'
import { HeritageIcon } from './Heritage'

type Props = { entityType: 'people' | 'families'; recordId: string; name: string }

export default function RecordShareButton({ entityType, recordId, name }: Props) {
  const person = entityType === 'people'
  function share() {
    openShare({
      title: person ? name : `عائلة ${name.replace(/^(أسرة|عائلة)\s+/u, '')}`,
      text: `${name}\nمن سجل أهل البلد في منصة صلة القرابة.`,
      url: cleanUrl(`#/${person ? 'person' : 'family'}/${encodeURIComponent(recordId)}`),
      fileName: name,
      render: async () => {
        const cards = await import('../share/cards')
        return person ? cards.personCard(recordId) : cards.familyCard(recordId)
      },
    })
  }
  return (
    <div className="record-share-wrap">
      <button className="record-share-trigger" type="button" onClick={share}>
        <HeritageIcon name="share" /><span>{person ? 'مشاركة الشخص' : 'مشاركة العائلة'}</span>
      </button>
    </div>
  )
}
