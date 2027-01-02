import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { shortName } from '../lib/arabicText'
import { lineageShare } from '../lib/lineageShare'
import { openShare, cleanUrl } from '../share/ShareSheet'
import { HeritageIcon } from './Heritage'

type Mode = 'network' | 'lineage'

const textOf = (root: ParentNode | null | undefined, selector: string) => root?.querySelector<HTMLElement>(selector)?.textContent?.trim() ?? ''

/** Adds the share button beside the tree heading for both tree views. */
export default function TreeImageShare() {
  const [target, setTarget] = useState<HTMLElement | null>(null)

  useEffect(() => {
    let frame = 0
    const locate = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        const section = document.querySelector<HTMLElement>('.kinship-section')
        const ready = section?.querySelector('.lin, .kinship-map')
        setTarget(ready ? section?.querySelector<HTMLElement>('.kinship-heading-actions') ?? null : null)
      })
    }
    locate()
    const observer = new MutationObserver(locate)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => { window.cancelAnimationFrame(frame); observer.disconnect() }
  }, [])

  function share() {
    const section = target?.closest<HTMLElement>('.kinship-section')
    if (!section) return
    const hierarchy = section.querySelector<HTMLElement>('.lin')
    const mode: Mode = hierarchy ? 'lineage' : 'network'
    if (mode === 'lineage') {
      const lineage = lineageShare()
      if (!lineage) return
      const title = `نسب ${lineage.root.name}`
      openShare({
        title, text: `${title}\nلاحظت اسمًا ناقصًا؟ افتح الرابط وأضفه.`, url: cleanUrl(), fileName: title,
        render: async () => (await import('../share/cards')).lineageCard(lineage),
      })
      return
    }
    const self = section.querySelector<HTMLElement>('.kin-self')
    const id = self?.dataset.personId
    if (!id) return
    const title = `شجرة ${shortName(textOf(self, 'strong'))}`
    openShare({
      title, text: `${title}\nلاحظت اسمًا ناقصًا؟ افتح الرابط وأضفه.`, url: cleanUrl(`#/person/${id}`), fileName: title,
      render: async () => (await import('../share/cards')).treeCard(id),
    })
  }

  return target ? createPortal(<button type="button" className="tree-image-share-launcher" onClick={share}><HeritageIcon name="share" />مشاركة</button>, target) : null
}
