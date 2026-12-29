// App-like motion. Everything here is progressive: content is fully visible without it,
// and nothing runs when the user asks the system for reduced motion.
const REVEAL_SELECTOR = [
  '.home-hub-tile',
  '.home-tree-card',
  '.home-kinship-shortcut-host',
  '.event-card',
  '.household-home-card',
  '.directory-person-card',
  '.directory-family-card',
  '.home-navigation-hub-item',
  '.top-ancestor-card',
  '.review-row',
  '.detail-page > *',
  '.tree-workspace > *',
].join(',')

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const seen = new WeakSet<Element>()
let batch = 0
let batchTimer = 0
let scanFrame = 0

const revealer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue
    revealer.unobserve(entry.target)
    if (reducedMotion.matches) continue
    entry.target.animate(
      [
        { opacity: 0, transform: 'translateY(18px) scale(.98)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 380, delay: Math.min(batch, 7) * 45, easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'backwards' },
    )
    batch += 1
    window.clearTimeout(batchTimer)
    batchTimer = window.setTimeout(() => { batch = 0 }, 120)
  }
}, { threshold: 0.01 })

function scan() {
  scanFrame = 0
  document.querySelectorAll(REVEAL_SELECTOR).forEach((element) => {
    if (seen.has(element)) return
    seen.add(element)
    revealer.observe(element)
  })
}

function scheduleScan() {
  if (!scanFrame) scanFrame = window.requestAnimationFrame(scan)
}

// Screens slide in from the reading direction, and from the opposite side when going back.
function setDirection(direction: 'forward' | 'back') {
  document.documentElement.dataset.nav = direction
}

window.addEventListener('sila:history-navigation', (event) => {
  const { direction } = (event as CustomEvent<{ direction?: string }>).detail ?? {}
  setDirection(direction === 'back' ? 'back' : 'forward')
}, true)
document.addEventListener('click', (event) => {
  if (event.target instanceof Element && !event.target.closest('.app-bar-back, .back-button')) setDirection('forward')
}, true)

setDirection('forward')
new MutationObserver(scheduleScan).observe(document.body, { childList: true, subtree: true })
scheduleScan()
