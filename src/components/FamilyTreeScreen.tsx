import { shown, withEdits } from '../lib/pending'
import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import PeoplePicker from './PeoplePicker'
import KinshipNetwork from './KinshipNetwork'
import LineageSummaryCard from './LineageSummaryCard'
import KinshipPath from './KinshipPath'

type PersonSummary = {
  id: string
  full_name: string
  gender: 'male' | 'female' | null
  birth_year: number | null
  family_id: string | null
  families?: { name?: string } | { name?: string }[] | null
}

type Props = {
  initialPersonId?: string | null
  onOpenPerson: (personId: string) => void
  onAddRelation: (personId?: string) => void
}

type Mode = 'tree' | 'branches' | 'path'

type SharedKinshipSelection = { fromId: string; toId: string }

function sharedKinshipSelection(): SharedKinshipSelection | null {
  if (typeof window === 'undefined') return null
  const params = new URL(window.location.href).searchParams
  if (params.get('kinshipMode') !== 'path') return null
  const fromId = params.get('kinshipFrom')?.trim() || ''
  const toId = params.get('kinshipTo')?.trim() || ''
  return fromId && toId && fromId !== toId ? { fromId, toId } : null
}

export default function FamilyTreeScreen({ initialPersonId, onOpenPerson, onAddRelation }: Props) {
  const sharedSelectionRef = useRef<SharedKinshipSelection | null>(sharedKinshipSelection())
  const [mode, setMode] = useState<Mode>(sharedSelectionRef.current ? 'path' : 'tree')
  const [focusId, setFocusId] = useState(initialPersonId ?? '')
  const [focus, setFocus] = useState<PersonSummary | null>(null)
  const [focusLoading, setFocusLoading] = useState(false)
  const [fromId, setFromId] = useState(sharedSelectionRef.current?.fromId ?? initialPersonId ?? '')
  const [toId, setToId] = useState(sharedSelectionRef.current?.toId ?? '')

  useEffect(() => {
    if (!initialPersonId || sharedSelectionRef.current) return
    setFocusId((current) => current || initialPersonId)
    setFromId((current) => current || initialPersonId)
  }, [initialPersonId])

  useEffect(() => {
    let cancelled = false
    async function loadFocus() {
      if (!supabase || !focusId) {
        setFocus(null)
        return
      }
      setFocusLoading(true)
      const { data } = await supabase
        .from('people')
        .select('id,full_name,gender,birth_year,family_id,families(name)')
        .eq('id', focusId)
        .or(shown())
        .maybeSingle()
      if (cancelled) return
      setFocus(withEdits('people', (data as PersonSummary | null) ?? null))
      setFocusLoading(false)
    }
    void loadFocus()
    return () => { cancelled = true }
  }, [focusId])

  return (
    <section className="family-tree-page">
      <header className="family-tree-hero">
        <div className="tree-hero-mark" aria-hidden="true">
          <span className="tree-dot d1" /><span className="tree-dot d2" /><span className="tree-dot d3" /><span className="tree-dot d4" /><i />
        </div>
        <div>
          <span className="tree-kicker">شجرة صلة</span>
          <h1>النسب والعلاقات</h1>
          <p>اختر شخصًا لترى والديه وأبناءه وأجداده.</p>
        </div>
      </header>

      <nav className="tree-mode-tabs" aria-label="أدوات شجرة العائلة">
        <button type="button" className={mode === 'tree' ? 'active' : ''} onClick={() => setMode('tree')}><b>الشجرة</b></button>
        <button type="button" className={mode === 'branches' ? 'active' : ''} onClick={() => setMode('branches')}><b>الفروع</b></button>
        <button type="button" className={mode === 'path' ? 'active' : ''} onClick={() => setMode('path')}><b>صلة القرابة</b></button>
      </nav>

      {mode !== 'path' ? (
        <div className="tree-workspace">
          <div className={`tree-who${focus ? ' is-chosen' : ''}`}>
            <PeoplePicker searchMode="broad" label="شجرة مَن تريد أن ترى؟" value={focusId} onChange={(id) => { setFocusId(id); if (id && !fromId) setFromId(id) }} />
            {focusLoading && !focus && <div className="tree-inline-loading">جارٍ تجهيز الشجرة…</div>}
          </div>

          {focus ? (
            <KinshipNetwork view={mode === 'branches' ? 'lineage' : 'network'} personGender={focus.gender} personId={focus.id} personName={focus.full_name} onOpenPerson={onOpenPerson} onAddRelation={() => onAddRelation(focus.id)} />
          ) : (
            <section className="tree-empty-stage">
              <div className="tree-empty-visual" aria-hidden="true"><span className="root">؟</span><span className="node n1" /><span className="node n2" /><span className="node n3" /><span className="node n4" /></div>
              <strong>اختر شخصًا لتبدأ الشجرة</strong>
              <p>اكتب الاسم في الأعلى، ثم اختره من القائمة.</p>
            </section>
          )}

          {focus && !focusLoading && mode === 'tree' && <LineageSummaryCard compact personId={focus.id} personName={focus.full_name} onOpenPerson={onOpenPerson} />}
        </div>
      ) : (
        <KinshipPath fromId={fromId} toId={toId} onFrom={setFromId} onTo={setToId} onOpenPerson={onOpenPerson} onAddRelation={(id) => onAddRelation(id)} />
      )}
    </section>
  )
}
