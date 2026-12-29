import type { CSSProperties } from 'react'
import { Portrait } from './Heritage'

export type KinshipPathStep = {
  step_no: number
  person_id: string
  full_name: string
  gender: 'male' | 'female' | null
  relation_type: string
  is_inferred: boolean
}

type Props = {
  path: KinshipPathStep[]
  fromPersonId: string
  toPersonId: string
  onOpenPerson: (personId: string) => void
}

export function kinshipStepLabel(type: string, gender: string | null) {
  if (type === 'self') return 'البداية'
  if (type === 'parent') return gender === 'female' ? 'أم' : gender === 'male' ? 'أب' : 'والد/والدة'
  if (type === 'child') return gender === 'female' ? 'ابنة' : gender === 'male' ? 'ابن' : 'ابن/ابنة'
  if (type === 'sibling') return gender === 'female' ? 'أخت' : gender === 'male' ? 'أخ' : 'أخ/أخت'
  if (type === 'spouse') return gender === 'female' ? 'زوجة' : gender === 'male' ? 'زوج' : 'زوج/زوجة'
  if (type === 'guardian') return 'وصاية'
  return 'صلة'
}

/**
 * The stored path relation is directional from the previous step to the next step.
 * The graph, however, is drawn as a family tree: parent above, child below.
 * For vertical edges we therefore label the lower person as ابن/ابنة of the upper
 * person, regardless of whether the traversal reached that parent by moving upward.
 */
export function kinshipVisualEdgeLabel(from: KinshipPathStep, to: KinshipPathStep) {
  if (to.relation_type === 'parent') {
    return from.gender === 'female' ? 'ابنة' : from.gender === 'male' ? 'ابن' : 'ابن/ابنة'
  }
  if (to.relation_type === 'child') {
    return to.gender === 'female' ? 'ابنة' : to.gender === 'male' ? 'ابن' : 'ابن/ابنة'
  }
  return kinshipStepLabel(to.relation_type, to.gender)
}

/** How the next person on the road is described from the previous one: "أبوه", "زوجتها"… */
export function roadLabel(previous: KinshipPathStep, step: KinshipPathStep) {
  const pronoun = previous.gender === 'female' ? 'ها' : 'ه'
  const female = step.gender === 'female'
  if (step.relation_type === 'parent') return `${female ? 'أم' : 'أبو'}${pronoun}`
  if (step.relation_type === 'child') return `${female ? 'ابنت' : 'ابن'}${pronoun}`
  if (step.relation_type === 'sibling') return `${female ? 'أخت' : 'أخو'}${pronoun}`
  if (step.relation_type === 'spouse') return `${female ? 'زوجت' : 'زوج'}${pronoun}`
  return kinshipStepLabel(step.relation_type, step.gender)
}

export default function KinshipPathGraph({ path, fromPersonId, toPersonId, onOpenPerson }: Props) {
  if (!path.length) return null

  return <ol className="kin-road" key={`${fromPersonId}-${toPersonId}`}>
    {path.map((step, index) => <li
      className={`kin-road-step${step.gender === 'female' ? ' female' : ''}${step.person_id === fromPersonId ? ' from' : ''}${step.person_id === toPersonId ? ' to' : ''}`}
      key={`${step.person_id}-${step.step_no}`}
      style={{ '--i': index } as CSSProperties}
    >
      {index > 0 && <span className="kin-road-link"><i aria-hidden="true" /><b>{roadLabel(path[index - 1], step)}</b></span>}
      <button type="button" data-person-id={step.person_id} onClick={() => onOpenPerson(step.person_id)}>
        <Portrait className="kin-road-avatar" gender={step.gender} name={step.full_name} />
        <strong>{step.full_name}</strong>
      </button>
    </li>)}
  </ol>
}
