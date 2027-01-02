import { useState } from 'react'
import { shortName } from '../lib/arabicText'
import LineageHierarchyView from './LineageHierarchyView'
import KinshipRelationshipNetwork from './KinshipRelationshipNetwork'

type Props = {
  personId: string
  personName: string
  personGender?: string | null
  onOpenPerson: (personId: string) => void
  onAddRelation?: () => void
  /** Set by the tree screen, whose own tabs choose the view. */
  view?: KinshipView
}

export type KinshipView = 'lineage' | 'network'

export default function KinshipNetwork({ personId, personName, personGender, onOpenPerson, onAddRelation, view }: Props) {
  const [chosen, setViewMode] = useState<KinshipView>('network')
  const viewMode = view ?? chosen

  return <section className="detail-section kinship-section">
    {view ? <div className="kinship-heading-actions tree-actions">
      <button type="button" onClick={() => onOpenPerson(personId)}>الملف</button>
      {onAddRelation && <button type="button" onClick={onAddRelation}>إضافة صلة</button>}
    </div> : <>
    <div className="kinship-heading">
      <div>
        <span className="eyebrow">شجرة النسب</span>
        <h2>شجرة {shortName(personName)}</h2>
        <p>اضغط على أي شخص لتنتقل الشجرة إليه.</p>
      </div>
      <div className="kinship-heading-actions">{onAddRelation && <button className="text-link" type="button" onClick={onAddRelation}>إضافة صلة</button>}</div>
    </div>

    <div className="kinship-view-tabs" role="tablist" aria-label="طريقة عرض الشجرة">
      <button type="button" role="tab" aria-selected={viewMode === 'network'} className={viewMode === 'network' ? 'active' : ''} onClick={() => setViewMode('network')}>الشجرة</button>
      <button type="button" role="tab" aria-selected={viewMode === 'lineage'} className={viewMode === 'lineage' ? 'active' : ''} onClick={() => setViewMode('lineage')}>الفروع والأجيال</button>
    </div>
    </>}

    {viewMode === 'network' ? (
      <KinshipRelationshipNetwork personGender={personGender} personId={personId} personName={personName} onOpenPerson={onOpenPerson} onAddRelation={onAddRelation} />
    ) : (
      <LineageHierarchyView personGender={personGender} personId={personId} personName={personName} onOpenPerson={onOpenPerson} onShowNetwork={() => setViewMode('network')} />
    )}
  </section>
}
