import { lazy, Suspense, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { loadAreaNews } from '../lib/areaNews'
import { openStory } from '../lib/comments'
import { openOverlay, useOverlay } from '../lib/overlayPage'
import { HeritageIcon } from './Heritage'
import { storyDate, type Story } from './NewsStory'

export const AREA_PARAM = 'area'
const AreaNewsScreen = lazy(() => import('./AreaNewsScreen'))
export const openAreaNews = (writing = false) => openOverlay(AREA_PARAM, writing ? 'write' : '1')

/** Two kinds of news, two lists. */
export function NewsTabs({ current, onFamilies }: { current: 'families' | 'area'; onFamilies?: () => void }) {
  return <div className="news-tabs" role="group" aria-label="نوع الأخبار">
    <button type="button" aria-pressed={current === 'families'} onClick={() => current !== 'families' && onFamilies?.()}>أخبار الأهل</button>
    <button type="button" aria-pressed={current === 'area'} onClick={() => current !== 'area' && openAreaNews()}>الأخبار العامة</button>
  </div>
}

/** The latest two on the home page, below the families' news. */
export function AreaNewsBand() {
  const [rows, setRows] = useState<Story[] | null>(null)
  useEffect(() => {
    let current = true
    loadAreaNews(0, 2).then((page) => { if (current) setRows(page.rows) }).catch((error) => console.warn('area news not loaded', error))
    return () => { current = false }
  }, [])
  return <section className="area-band" aria-label="الأخبار العامة">
    <button className="area-band-head" type="button" onClick={() => openAreaNews()}><HeritageIcon name="area" /><span><strong>الأخبار العامة</strong><small>المستشفى والمدارس والخدمات والمناسبات العامة</small></span></button>
    {rows?.map((row) => <button className="area-band-row" key={row.id} type="button" onClick={() => openStory(row.id)}><b>{row.title}</b>{row.event_date && <time>{storyDate(row.event_date)}</time>}</button>)}
  </section>
}

export default function AreaNewsHost() {
  const { value, target } = useOverlay(AREA_PARAM, 'area-active')
  return value !== null && target ? createPortal(<Suspense fallback={<section className="area-screen" aria-label="جارٍ التحميل" />}><AreaNewsScreen startWriting={value === 'write'} /></Suspense>, target) : null
}
