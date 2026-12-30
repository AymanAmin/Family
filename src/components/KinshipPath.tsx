import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { arabicCount, shortName, stepsCount } from '../lib/arabicText'
import { kinshipOf, kinshipTitle } from '../lib/kinshipWords'
import { cleanUrl, openShare } from '../share/ShareSheet'
import { HeritageIcon, Portrait } from './Heritage'
import KinshipPathGraph, { type KinshipPathStep } from './KinshipPathGraph'
import PeoplePicker from './PeoplePicker'

type Road = { marriages: number; steps: KinshipPathStep[] }
type Known = { from_name: string; to_name: string; missing_from_parent_slots: number; missing_to_parent_slots: number; path: KinshipPathStep[] | null }
type Answer = { key: string; roads: Road[]; missing: string[] }

const LONG = 7
const walked = (road: Road) => stepsCount(road.steps.length - 1)
const kind = (road: Road) => road.marriages ? 'مصاهرة' : 'نسب'
const title = (road: Road) => { const words = kinshipTitle(road.steps); return words.split(' ').length > LONG ? 'قرابة بعيدة بالمصاهرة' : words }
function relation(road: Road) {
  const from = shortName(road.steps[0].full_name)
  const words = kinshipOf(road.steps, from)
  return words.split(' ').length - from.split(' ').length > LONG ? `من أقارب ${from} بالمصاهرة` : words
}
/** Where two lines of blood meet, unless one of the two is that person. */
function meeting(road: Road) {
  if (road.marriages) return ''
  const top = road.steps.findIndex((step, index) => step.relation_type === 'parent' && road.steps[index + 1]?.relation_type === 'child')
  return top > 0 ? road.steps[top].full_name : ''
}

async function find(from: string, to: string): Promise<Omit<Answer, 'key'>> {
  const { data, error } = await supabase!.rpc('get_kinship_paths_v1', { p_from: from, p_to: to })
  if (error) throw error
  const roads = (data ?? []) as Road[]
  if (roads.length) return { roads, missing: [] }
  // Further away than that: the wider search knows one road at most, and what is missing.
  const { data: wide, error: failure } = await supabase!.rpc('get_kinship_relationship', { p_from_person_id: from, p_to_person_id: to, p_max_depth: 8 })
  if (failure) throw failure
  const row = ((wide ?? []) as Known[])[0]
  if (!row) return { roads: [], missing: [] }
  if (row.path && row.path.length > 1) return { roads: [{ steps: row.path, marriages: row.path.filter((step) => step.relation_type === 'spouse').length }], missing: [] }
  return { roads: [], missing: [row.missing_from_parent_slots > 0 ? row.from_name : '', row.missing_to_parent_slots > 0 ? row.to_name : ''].filter(Boolean) }
}

function Result({ roads, fromId, toId, onOpenPerson }: { roads: Road[]; fromId: string; toId: string; onOpenPerson: (id: string) => void }) {
  const [chosen, setChosen] = useState(0)
  const road = roads[chosen]
  const from = road.steps[0]
  const to = road.steps[road.steps.length - 1]
  const words = relation(road)
  const apex = meeting(road)

  function share() {
    const sentence = `${shortName(to.full_name)} ${words}`
    const detail = apex ? `يلتقيان عند ${apex}` : ''
    openShare({
      title: sentence, text: [sentence, detail].filter(Boolean).join('\n'), fileName: sentence,
      url: cleanUrl('#/tree', { kinshipFrom: fromId, kinshipTo: toId, kinshipMode: 'path' }),
      render: async () => (await import('../share/cards')).kinshipCard({ sentence, detail, blood: !road.marriages, marriage: road.marriages > 0, path: road.steps }),
    })
  }

  return <>
    <section className="kin-answer" aria-live="polite">
      <div className="kin-pair" aria-hidden="true"><Portrait className="kin-face" gender={to.gender} name={to.full_name} /><i /><Portrait className="kin-face" gender={from.gender} name={from.full_name} /></div>
      <p><b>{shortName(to.full_name)}</b><strong>{words}</strong></p>
      <small>{kind(road)}، {walked(road)}{apex && <>. يلتقيان عند {apex}</>}</small>
    </section>

    {roads.length > 1 && <section className="kin-choices">
      <h2>بينهما {arabicCount(roads.length, { one: 'صلة واحدة', two: 'صلتان', few: 'صلات', many: 'صلة' })}</h2>
      <div role="radiogroup" aria-label="اختر الصلة">
        {roads.map((item, index) => <button key={index} type="button" role="radio" aria-checked={index === chosen} onClick={() => setChosen(index)}>
          <i aria-hidden="true" /><span><strong>{title(item)}</strong><small>{kind(item)}، {walked(item)}</small></span>{index === 0 && <b>الأقرب</b>}
        </button>)}
      </div>
    </section>}

    <section className="kin-road-card">
      <header><h2>الطريق بينهما</h2><button type="button" onClick={share}><HeritageIcon name="share" />مشاركة</button></header>
      <KinshipPathGraph key={chosen} path={road.steps} fromPersonId={fromId} toPersonId={toId} onOpenPerson={onOpenPerson} />
    </section>
  </>
}

type Props = { fromId: string; toId: string; onFrom: (id: string) => void; onTo: (id: string) => void; onOpenPerson: (id: string) => void; onAddRelation: (id: string) => void }

/** What is one person to another: every way they are related, the closest first. */
export default function KinshipPath({ fromId, toId, onFrom, onTo, onOpenPerson, onAddRelation }: Props) {
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [failed, setFailed] = useState('')
  const [again, setAgain] = useState(0)
  const top = useRef<HTMLDivElement>(null)
  const key = fromId && toId && fromId !== toId ? `${fromId}:${toId}` : ''

  useEffect(() => {
    if (!key) return
    let current = true
    const [from, to] = key.split(':')
    setFailed('')
    find(from, to).then((found) => {
      if (!current) return
      setAnswer({ key, ...found })
      window.setTimeout(() => {
        const box = top.current?.getBoundingClientRect()
        if (box && box.top > window.innerHeight * 0.6) top.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
      }, 60)
    }).catch((error) => { if (current) { console.error('kinship not found', error); setFailed(key) } })
    return () => { current = false }
  }, [key, again])

  const ready = answer?.key === key ? answer : null
  return <div className="kinship-path-workspace">
    <section className="path-picker-card kin-pick">
      <h2>ما صلة فلان بفلان؟</h2>
      <PeoplePicker searchMode="broad" label="صلة مَن" value={toId} onChange={onTo} excludeId={fromId || undefined} />
      <button className="kin-swap" type="button" disabled={!fromId && !toId} onClick={() => { onFrom(toId); onTo(fromId) }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4v15m0 0-4-4m4 4 4-4M16 20V5m0 0-4 4m4-4 4 4" /></svg>بدّل بينهما</button>
      <PeoplePicker searchMode="broad" label="بمَن" value={fromId} onChange={onFrom} excludeId={toId || undefined} />
    </section>
    <div ref={top} className="kin-result">
      {!key ? null
        : failed === key ? <section className="kin-none"><p>تعذر حساب الصلة. تأكد من الاتصال.</p><button type="button" onClick={() => setAgain((value) => value + 1)}>أعد المحاولة</button></section>
          : !ready ? <div className="kin-wait" role="status" aria-label="جارٍ البحث عن الصلة" />
            : ready.roads.length ? <Result key={key} roads={ready.roads} fromId={fromId} toId={toId} onOpenPerson={onOpenPerson} />
              : <section className="kin-none"><strong>لم نجد صلة مسجلة بينهما</strong><p>{ready.missing.length ? `ربما تظهر إذا أُضيف والدا ${ready.missing.join(' و')}.` : 'ربما تظهر إذا أُضيف أجداد أبعد.'}</p><button type="button" onClick={() => onAddRelation(toId)}>أضف صلة</button></section>}
    </div>
  </div>
}
