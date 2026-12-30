import { lazy, Suspense, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { AFTER_LOGIN, openStory, STORY } from '../lib/comments'
import { useOverlay } from '../lib/overlayPage'
import { supabase } from '../lib/supabase'

const StoryScreen = lazy(() => import('./StoryScreen'))

export default function StoryHost() {
  const { value, target } = useOverlay(STORY, 'story-active')
  useEffect(() => {
    if (!supabase) return
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) return
      let id: string | null = null
      try { id = sessionStorage.getItem(AFTER_LOGIN); sessionStorage.removeItem(AFTER_LOGIN) } catch { /* nothing to return to */ }
      if (id) window.setTimeout(() => openStory(id), 900)
    })
    return () => subscription.unsubscribe()
  }, [])
  return value !== null && target ? createPortal(<Suspense fallback={<section className="story-screen" aria-label="جارٍ التحميل" />}><StoryScreen key={value} id={value} /></Suspense>, target) : null
}
