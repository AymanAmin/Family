import { lazy, Suspense } from 'react'
import { createPortal } from 'react-dom'
import { openOverlay, useOverlay } from '../lib/overlayPage'
import { HeritageIcon } from './Heritage'

const PARAM = 'family'
const MyFamilyScreen = lazy(() => import('./MyFamilyScreen'))
export const openMyFamily = () => openOverlay(PARAM, '1')

export default function MyFamilyHost() {
  const { value, target } = useOverlay(PARAM, 'family-active')
  if (value === null || !target) return null
  return createPortal(<Suspense fallback={<section className="family-screen" aria-label="جارٍ التحميل" />}><MyFamilyScreen /></Suspense>, target)
}

/** On the home page of anyone signed in. Tying the account to a person is the first question inside. */
export function MyFamilyCard({ known }: { known: boolean }) {
  return <button className="family-invite" type="button" onClick={openMyFamily}>
    <HeritageIcon name="families" /><span><strong>أكمل بيانات أهلك</strong><small>{known ? 'أسئلة قصيرة عن والديك وأجدادك وإخوتك' : 'قل لنا من أنت، ثم أجب عن أسئلة قصيرة'}</small></span>
  </button>
}
