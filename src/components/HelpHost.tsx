import { lazy, Suspense } from 'react'
import { createPortal } from 'react-dom'
import { asTopic, HELP_PARAM } from '../lib/help'
import { useOverlay } from '../lib/overlayPage'

const HelpScreen = lazy(() => import('./HelpScreen'))

/** Shows the help page over whatever screen is open, so a half-filled form is still there on return. */
export default function HelpHost() {
  const { value, target } = useOverlay(HELP_PARAM, 'help-active')
  if (value === null || !target) return null
  return createPortal(<Suspense fallback={<section className="help-screen" aria-label="جارٍ التحميل" />}><HelpScreen topic={asTopic(value)} /></Suspense>, target)
}
