import type { KinshipPathStep } from './KinshipPathGraph'
import { kinshipSentence } from '../lib/arabicText'
import { openShare, cleanUrl } from '../share/ShareSheet'
import { HeritageIcon } from './Heritage'

type Props = {
  fromPersonId: string
  toPersonId: string
  fromName: string
  toName: string
  relationshipLabel: string
  relationshipDetail: string
  viaMarriage: boolean
  isBloodRelation: boolean
  path: KinshipPathStep[]
}

export default function KinshipPathImageShare(props: Props) {
  function share() {
    const sentence = kinshipSentence(props.fromName, props.toName, props.relationshipLabel)
    openShare({
      title: sentence,
      text: [sentence, props.relationshipDetail].filter(Boolean).join('\n'),
      url: cleanUrl('#/tree', { kinshipFrom: props.fromPersonId, kinshipTo: props.toPersonId, kinshipMode: 'path' }),
      fileName: sentence,
      render: async () => (await import('../share/cards')).kinshipCard({
        sentence, detail: props.relationshipDetail, blood: props.isBloodRelation, marriage: props.viaMarriage, path: props.path,
      }),
    })
  }
  return <button type="button" className="kinship-path-share-launcher" onClick={share}><HeritageIcon name="share" />مشاركة</button>
}
