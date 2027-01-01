import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { fetchPeoplePage, type AreaCount, type DirectoryFilters } from '../lib/directoryData'
import { arabicCount } from '../lib/arabicText'

const people = (count: number) => arabicCount(count, { one: 'فردًا واحدًا', two: 'فردين', few: 'أفراد', many: 'فردًا' })
/** The chosen filters in words, without the area, which the heading names. */
export const filterWords = (filters: DirectoryFilters) => [
  filters.no_area && 'بلا منطقة', filters.gender === 'male' && 'ذكور', filters.gender === 'female' && 'إناث', filters.life === 'alive' && 'أحياء', filters.life === 'dead' && 'متوفون',
  filters.photo && 'لديهم صورة', filters.verified && 'موثّقون', filters.sort === 'name' && 'بالترتيب الأبجدي',
].filter((word): word is string => Boolean(word))

const Pin = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21z" /><circle cx="12" cy="9.500" r="2.400" /></svg>
type Props = { term: string; filters: DirectoryFilters; areas: AreaCount[]; noArea: number; onChange: (next: DirectoryFilters) => void }

function Choices<T extends string>({ label, value, options, onChange }: { label: string; value: T | ''; options: [T | '', string][]; onChange: (next: T | undefined) => void }) {
  return <fieldset className="filter-choices"><legend>{label}</legend><div>{options.map(([id, text]) => <button key={id || 'all'} type="button" aria-pressed={value === id} onClick={() => onChange(id || undefined)}>{text}</button>)}</div></fieldset>
}

function Sheet({ term, filters, areas: shownAreas, noArea: shownNone, onChange, onClose }: Props & { onClose: () => void }) {
  const [draft, setDraft] = useState(filters)
  const [areas, setAreas] = useState(shownAreas)
  const [none, setNone] = useState(shownNone)
  const [total, setTotal] = useState<number | null>(null)
  const sheet = useRef<HTMLElement>(null)
  const set = (part: DirectoryFilters) => setDraft((current) => ({ ...current, ...part }))

  useEffect(() => {
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    sheet.current?.focus()
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', onKey) }
  }, [onClose])
  // The answer is counted before he leaves the sheet, and is then already here when he does.
  useEffect(() => {
    let current = true
    void fetchPeoplePage(0, term, draft).then((page) => { if (!current) return; setTotal(page.count); setAreas(page.areas); if (shownNone) setNone(page.noArea) }).catch((): void => { if (current) setTotal(null) })
    return () => { current = false }
  }, [draft, term, shownNone])

  const listed = draft.area && !areas.some((item) => item.name === draft.area) ? [{ name: draft.area, count: 0 }, ...areas] : areas
  return createPortal(<div className="record-edit-overlay" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section ref={sheet} tabIndex={-1} className="record-edit-sheet quick-news filter-sheet" role="dialog" aria-modal="true" aria-label="تصفية الأفراد">
      <div className="record-edit-heading"><div><h2>تصفية الأفراد</h2></div><button type="button" onClick={onClose} aria-label="إغلاق">×</button></div>
      <div className="filter-body">
        {(listed.length > 0 || none > 0) && <fieldset className="filter-areas"><legend>المنطقة</legend><div>
          <button type="button" aria-pressed={!draft.area && !draft.no_area} onClick={() => set({ area: undefined, no_area: undefined })}>كل المناطق</button>
          {listed.map((item) => <button key={item.name} type="button" aria-pressed={draft.area === item.name} onClick={() => set({ area: item.name, no_area: undefined })}>{item.name}<b>{item.count}</b></button>)}
          {none > 0 && <button type="button" aria-pressed={Boolean(draft.no_area)} onClick={() => set({ area: undefined, no_area: true })}>بلا منطقة<b>{none}</b></button>}
        </div></fieldset>}
        <Choices label="النوع" value={draft.gender ?? ''} options={[['', 'الكل'], ['male', 'ذكور'], ['female', 'إناث']]} onChange={(gender) => set({ gender })} />
        <Choices label="الحالة" value={draft.life ?? ''} options={[['', 'الكل'], ['alive', 'أحياء'], ['dead', 'متوفون']]} onChange={(life) => set({ life })} />
        <Choices label="الترتيب" value={draft.sort ?? ''} options={[['', term ? 'الأقرب' : 'الأحدث'], ['name', 'أبجدي']]} onChange={(sort) => set({ sort })} />
        <div className="filter-switches">{([['photo', 'لديهم صورة'], ['verified', 'موثّقون']] as const).map(([key, text]) => <label key={key}><span>{text}</span><input type="checkbox" role="switch" checked={Boolean(draft[key])} onChange={(event) => set({ [key]: event.target.checked || undefined })} /></label>)}</div>
      </div>
      <footer className="filter-foot">
        <button className="primary" type="button" disabled={total === 0} onClick={() => { onChange(draft); onClose() }}>{total === null ? 'اعرض النتيجة' : total === 0 ? 'لا أحد بهذه الشروط' : `اعرض ${people(total)}`}</button>
        <button type="button" disabled={!Object.values(draft).some(Boolean)} onClick={() => setDraft({})}>مسح</button>
      </footer>
    </section>
  </div>, document.body)
}

/** One tap for an area, one button for everything else. */
export default function DirectoryFilterBar(props: Props) {
  const { filters, areas, onChange } = props
  const [open, setOpen] = useState(false)
  const row = useRef<HTMLDivElement>(null)
  const more = [filters.no_area, filters.gender, filters.life, filters.photo, filters.verified, filters.sort].filter(Boolean).length
  const listed = filters.area && !areas.some((item) => item.name === filters.area) ? [{ name: filters.area, count: 0 }, ...areas] : areas
  useEffect(() => { row.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }) }, [filters.area])
  return <div className="filter-bar">
    <button className={`filter-open${more ? ' active' : ''}`} type="button" aria-haspopup="dialog" aria-label={more ? `تصفية، ${more} مفعّلة` : 'تصفية'} onClick={() => setOpen(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.600" /><circle cx="8" cy="17" r="2.600" /></svg>تصفية{more > 0 && <b>{more}</b>}</button>
    {listed.length > 0 && <div ref={row} className="filter-strip" role="group" aria-label="المنطقة">
      <button type="button" aria-pressed={!filters.area} onClick={() => onChange({ ...filters, area: undefined })}>كل المناطق</button>
      {listed.map((item) => <button key={item.name} type="button" aria-pressed={filters.area === item.name} onClick={() => onChange({ ...filters, area: filters.area === item.name ? undefined : item.name, no_area: undefined })}><Pin />{item.name}<b>{item.count}</b></button>)}
    </div>}
    {open && <Sheet {...props} onClose={() => setOpen(false)} />}
  </div>
}
