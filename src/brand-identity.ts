const LOGO_URL = `${import.meta.env.BASE_URL}brand/sila-mark.svg?v=nubia1`

function enhanceBrandMark(): void {
  const mark = document.querySelector<HTMLElement>('.brand-mark')
  if (!mark) return

  const current = mark.querySelector<HTMLImageElement>('img')
  if (current?.dataset.silaApprovedLogo === '1' && current.complete && current.naturalWidth > 0) return

  const image = document.createElement('img')
  image.src = LOGO_URL
  image.alt = ''
  image.decoding = 'async'
  image.loading = 'eager'
  image.className = 'sila-brand-image'
  image.dataset.silaApprovedLogo = '1'

  image.addEventListener('error', () => {
    mark.replaceChildren(document.createTextNode('ص'))
    mark.dataset.silaBrand = 'fallback'
  })

  mark.replaceChildren(image)
  mark.dataset.silaBrand = '11'
}

function enhanceBrandName(): void {
  document.querySelectorAll<HTMLElement>('.brand strong').forEach((title) => {
    if (title.textContent !== 'صلة القرابة') title.textContent = 'صلة القرابة'
  })
  if (document.title !== 'صلة القرابة') document.title = 'صلة القرابة'
}

function applyBrandIdentity(): void {
  enhanceBrandMark()
  enhanceBrandName()
}

let scheduled = false
function scheduleBrandIdentity(): void {
  if (scheduled) return
  scheduled = true
  window.setTimeout((): void => {
    scheduled = false
    applyBrandIdentity()
  }, 0)
}

const observer = new MutationObserver((): void => scheduleBrandIdentity())
observer.observe(document.documentElement, { childList: true, subtree: true })
window.addEventListener('hashchange', scheduleBrandIdentity)
window.addEventListener('popstate', scheduleBrandIdentity)
scheduleBrandIdentity()
