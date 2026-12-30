import { lazy, Suspense, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { shortName } from '../lib/arabicText'
import { onLinkChange, readGuest, sendWaiting, shouldSendNow, waitingAnswers } from '../lib/familyQuestions'
import { inviteFamily } from '../lib/invite'
import { openOverlay, useOverlay } from '../lib/overlayPage'
import { supabase } from '../lib/supabase'
import { HeritageIcon } from './Heritage'

const PARAM = 'family'
const MyFamilyScreen = lazy(() => import('./MyFamilyScreen'))
export const openMyFamily = () => openOverlay(PARAM, '1')

export default function MyFamilyHost() {
  const { value, target } = useOverlay(PARAM, 'family-active')

  // Someone who answered first and signed in to send: finish it for them.
  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session || !shouldSendNow()) return
      // Outside the callback: calling the database inside it blocks the sign-in.
      window.setTimeout(() => { if (shouldSendNow()) void sendWaiting().then(openMyFamily).catch((error: unknown) => console.error('waiting answers not sent', error)) }, 0)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  if (value === null || !target) return null
  return createPortal(<Suspense fallback={<section className="family-screen" aria-label="جارٍ التحميل" />}><MyFamilyScreen /></Suspense>, target)
}

/** On the home page. Works before any account: the visitor finds their own name first. */
export function MyFamilyCard({ known }: { known: boolean }) {
  const [, refresh] = useState(0)
  useEffect(() => onLinkChange(() => refresh((count) => count + 1)), [])
  const guest = readGuest()
  const waiting = waitingAnswers().length
  const ready = known || guest
  return <div className="family-home"><button className="family-invite" type="button" onClick={openMyFamily}>
    <HeritageIcon name="families" /><span>
      <strong>{ready ? 'أكمل بيانات أهلك' : 'من أنت في السجل؟'}</strong>
      <small>{waiting ? 'عندك أجوبة محفوظة لم تصل بعد' : known ? 'أسئلة قصيرة عن والديك وأجدادك وإخوتك' : guest ? `أهلًا ${shortName(guest.name)}، بقيت أسئلة قصيرة عن أهلك` : 'ابحث عن اسمك وساعدنا نكمل أهلك، بلا حساب'}</small>
    </span>
  </button>
  <button className="family-ask" type="button" onClick={inviteFamily}><HeritageIcon name="share" />ادعُ أهلك في واتساب</button></div>
}
