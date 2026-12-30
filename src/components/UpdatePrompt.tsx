import { useCallback, useEffect, useRef, useState } from 'react'
import { arabicCount } from '../lib/arabicText'
import { newerThanThisBuild, type NewsItem } from '../lib/whatsNew'

const CHECK_EVERY_MS = 10 * 60 * 1000
const MIN_GAP_MS = 45 * 1000
const SHOWN = 3

/** Hashed bundle names in a page identify the published build exactly. */
function buildSignature(root: ParentNode): string {
  return Array.from(root.querySelectorAll('script[type="module"][src], link[rel="stylesheet"][href]'))
    .map((element) => element.getAttribute('src') ?? element.getAttribute('href') ?? '')
    .filter((url) => url.includes('/assets/'))
    .map((url) => url.split('/').pop() ?? '')
    .sort()
    .join('|')
}

// Read once at startup: lazily loaded screens add their own stylesheets to <head> later.
const runningBuild = typeof document === 'undefined' ? '' : buildSignature(document)

async function publishedBuild(cache: RequestCache): Promise<{ build: string; items: NewsItem[] }> {
  const response = await fetch(import.meta.env.BASE_URL, { cache, headers: { accept: 'text/html' } })
  if (!response.ok) return { build: '', items: [] }
  const page = new DOMParser().parseFromString(await response.text(), 'text/html')
  return { build: buildSignature(page), items: newerThanThisBuild(page) }
}

export default function UpdatePrompt() {
  const [availableBuild, setAvailableBuild] = useState('')
  const [items, setItems] = useState<NewsItem[]>([])
  const [dismissedBuild, setDismissedBuild] = useState('')
  const [updating, setUpdating] = useState(false)
  const lastCheckRef = useRef(0)

  const check = useCallback(async (force = false) => {
    if (!runningBuild || !navigator.onLine) return
    if (!force && Date.now() - lastCheckRef.current < MIN_GAP_MS) return
    lastCheckRef.current = Date.now()
    try {
      const published = await publishedBuild('no-store')
      setItems(published.items)
      setAvailableBuild(published.build && published.build !== runningBuild ? published.build : '')
    } catch {
      // Offline or a flaky connection: the next check will pick it up.
    }
  }, [])

  useEffect(() => {
    if (!import.meta.env.PROD) return

    const onVisible = (): void => { if (document.visibilityState === 'visible') void check() }
    const onOnline = (): void => { void check() }
    // A deploy removes old bundles, so a screen that fails to load means this build is outdated.
    const onMissingChunk = (): void => { setDismissedBuild(''); void check(true) }

    const first = window.setTimeout(onOnline, 4000)
    const timer = window.setInterval(onOnline, CHECK_EVERY_MS)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    window.addEventListener('vite:preloadError', onMissingChunk)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('vite:preloadError', onMissingChunk)
    }
  }, [check])

  async function update() {
    setUpdating(true)
    try {
      const registration = await navigator.serviceWorker?.getRegistration()
      await registration?.update()
      // Replace the cached page so the reload opens the new build.
      await publishedBuild('reload')
    } catch {
      // Reload anyway; the browser revalidates the page itself.
    }
    window.location.reload()
  }

  if (!availableBuild || availableBuild === dismissedBuild) return null

  return (
    <aside className="update-prompt" role="status">
      <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.6" /><path d="M20 4.500V11h-6.500" /></svg>
      <span><strong>يوجد تحديث جديد</strong><small>{items.length ? 'الجديد فيه:' : 'تحسينات وإصلاحات'}</small></span>
      <button className="update-prompt-go" type="button" disabled={updating} onClick={() => void update()}>{updating ? 'جارٍ التحديث…' : 'تحديث'}</button>
      <button className="update-prompt-close" type="button" aria-label="لاحقًا" onClick={() => setDismissedBuild(availableBuild)}>×</button>
      {items.length > 0 && <ul>{items.slice(0, SHOWN).map((item) => <li key={item.title}>{item.title}</li>)}{items.length > SHOWN && <li>و{arabicCount(items.length - SHOWN, { one: 'تحديث آخر', two: 'تحديثان آخران', few: 'تحديثات أخرى', many: 'تحديثًا آخر' })}</li>}</ul>}
    </aside>
  )
}
