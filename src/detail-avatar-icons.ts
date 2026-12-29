import './admin-person-attribution'

type DetailRoute = { kind: 'person' | 'family'; id: string } | null

let scheduled = false
let lastRouteKey = ''

const familyIcon = `
<svg data-detail-avatar-icon viewBox="0 0 64 64" aria-hidden="true" focusable="false">
  <circle cx="32" cy="20" r="7.5" fill="none" stroke="currentColor" stroke-width="3.6" />
  <circle cx="17" cy="29" r="6" fill="none" stroke="currentColor" stroke-width="3.2" />
  <circle cx="47" cy="29" r="6" fill="none" stroke="currentColor" stroke-width="3.2" />
  <path d="M20 53c1.4-11 5.5-16.5 12-16.5S42.6 42 44 53" fill="none" stroke="currentColor" stroke-width="3.8" stroke-linecap="round" />
  <path d="M5.5 52c1-8.8 4.8-13.2 11.5-13.2 3 0 5.4.8 7.2 2.5M58.5 52c-1-8.8-4.8-13.2-11.5-13.2-3 0-5.4.8-7.2 2.5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" />
</svg>`

function routeInfo(): DetailRoute {
  const match = window.location.hash.match(/^#\/(person|family)\/([^/?#]+)/)
  if (!match) return null
  return { kind: match[1] as 'person' | 'family', id: decodeURIComponent(match[2]) }
}

function enhanceDetailAvatar(): void {
  scheduled = false
  const route = routeInfo()
  if (!route) return

  const avatar = document.querySelector<HTMLElement>('.detail-page .detail-hero .detail-avatar')
  if (!avatar) return

  const routeKey = `${route.kind}:${route.id}`
  if (lastRouteKey === routeKey && avatar.querySelector('svg[data-detail-avatar-icon]')) return

  if (route.kind === 'family') {
    avatar.innerHTML = familyIcon
    avatar.classList.add('detail-avatar--icon', 'detail-avatar--family-icon')
    avatar.setAttribute('aria-label', 'أيقونة عائلة')
    lastRouteKey = routeKey
    return
  }

  lastRouteKey = routeKey
}

function scheduleEnhance(): void {
  if (scheduled) return
  scheduled = true
  window.setTimeout((): void => {
    enhanceDetailAvatar()
  }, 0)
}

window.addEventListener('hashchange', (): void => {
  lastRouteKey = ''
  scheduleEnhance()
})

const observer = new MutationObserver((): void => {
  scheduleEnhance()
})
observer.observe(document.documentElement, { childList: true, subtree: true })
scheduleEnhance()
