import { lazy, Suspense } from 'react'
import { createPortal } from 'react-dom'
import { openOverlay, useOverlay } from '../lib/overlayPage'
import { HeritageIcon } from './Heritage'

const PARAM = 'memories'
const MemoriesScreen = lazy(() => import('./MemoriesScreen'))
export const openMemories = () => openOverlay(PARAM, '1')

export function MemoriesBand() {
  return <button className="departed-band memories-band" type="button" onClick={openMemories}><HeritageIcon name="thanks" /><span><strong>ذكريات البلد</strong><small>حكايات الكبار، مكتوبة وبأصواتهم</small></span></button>
}

export default function MemoriesHost() {
  const { value, target } = useOverlay(PARAM, 'memories-active')
  return value !== null && target ? createPortal(<Suspense fallback={<section className="memories-screen" aria-label="جارٍ التحميل" />}><MemoriesScreen /></Suspense>, target) : null
}
