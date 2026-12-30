import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { normalizeArabicSearch } from '../lib/arabicSearch'
import { closeOverlay, openOverlay, useOverlay } from '../lib/overlayPage'
import { supabase } from '../lib/supabase'
import { HeritageIcon, Portrait } from './Heritage'

const PARAM = 'departed'
export const openDeparted = () => openOverlay(PARAM, '1')
type Departed = { id: string; full_name: string; gender: string | null; birth_year: number | null; death_date: string | null; photo_url: string | null }

const years = (row: Departed) => {
  const death = row.death_date?.slice(0, 4)
  return row.birth_year && death ? `${row.birth_year} – ${death}` : death ? `توفي${row.gender === 'female' ? 'ت' : ''} سنة ${death}` : row.birth_year ? `من مواليد ${row.birth_year}` : ''
}

/** Quiet strip on the home page. */
export function DepartedBand() {
  return <button className="departed-band" type="button" onClick={openDeparted}><HeritageIcon name="death" /><span><strong>رحمهم الله</strong><small>أسماء الراحلين من أهل البلد، ودعاء لهم</small></span></button>
}

function Page() {
  const [rows, setRows] = useState<Departed[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [round, setRound] = useState(0)
  const [term, setTerm] = useState('')

  useEffect(() => {
    let current = true
    setFailed(false)
    void (async () => {
      const all: Departed[] = []
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase!.from('people').select('id,full_name,gender,birth_year,death_date,photo_url').eq('status', 'approved').eq('is_deceased', true).is('archived_at', null).order('full_name').order('id').range(from, from + 999)
        if (error) throw error
        all.push(...(data as Departed[]))
        if (data.length < 1000) break
      }
      if (current) setRows(all)
    })().catch((error: unknown) => { console.error('departed not loaded', error); if (current) setFailed(true) })
    return () => { current = false }
  }, [round])

  function openPerson(id: string) {
    const url = new URL(window.location.href)
    url.search = ''
    url.hash = `/person/${id}`
    window.location.assign(url.toString())
  }

  const wanted = normalizeArabicSearch(term)
  const shown = (rows ?? []).filter((row) => normalizeArabicSearch(row.full_name).includes(wanted))
  return <section className="departed-screen" aria-label="رحمهم الله">
    <header className="departed-head"><button type="button" onClick={() => closeOverlay(PARAM)}>رجوع</button><HeritageIcon name="death" /><h1>رحمهم الله</h1><p>اللهم اغفر لهم وارحمهم، وعافهم واعف عنهم، واجمعنا بهم في جنات النعيم.</p></header>
    {failed ? <div className="empty-state"><strong>تعذر تحميل الأسماء</strong><button type="button" onClick={() => setRound(round + 1)}>حاول مرة أخرى</button></div>
      : !rows ? <div className="directory-person-list arch-skeleton" aria-label="جارٍ التحميل"><span /><span /><span /></div>
        : !rows.length ? <div className="empty-state"><strong>لا أسماء بعد</strong></div>
          : <>
            {rows.length > 12 && <input className="departed-search" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="ابحث عن اسم" aria-label="ابحث عن اسم" />}
            <ul className="departed-list">{shown.map((row) => <li key={row.id}><button type="button" data-person-id={row.id} onClick={() => openPerson(row.id)}>
              {row.photo_url ? <span className="departed-face"><img src={row.photo_url} alt="" loading="lazy" referrerPolicy="no-referrer" /></span> : <Portrait className="departed-face" gender={row.gender} name={row.full_name} />}
              <span><strong>{row.full_name}</strong>{years(row) && <small>{years(row)}</small>}</span></button></li>)}</ul>
            {!shown.length && <p className="departed-none">لا يوجد اسم مطابق.</p>}
          </>}
  </section>
}

export default function DepartedHost() {
  const { value, target } = useOverlay(PARAM, 'departed-active')
  return value !== null && target ? createPortal(<Page />, target) : null
}
