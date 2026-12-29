import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { shortName } from '../lib/arabicText'
import type { LineageShare } from '../share/cards'
import type { SharePerson } from '../share/sheet'
import { openShare, cleanUrl } from '../share/ShareSheet'
import { HeritageIcon } from './Heritage'

type Mode = 'network' | 'lineage'

const textOf = (root: ParentNode | null | undefined, selector: string) => root?.querySelector<HTMLElement>(selector)?.textContent?.trim() ?? ''

function personOf(element: Element, selector = 'strong'): SharePerson {
  return { id: (element as HTMLElement).dataset.personId, gender: (element as HTMLElement).dataset.gender || null, name: textOf(element, selector) || element.textContent?.trim() || '' }
}

/** Reads the lineage exactly as opened on screen, so the picture holds the branches the reader chose. */
function readLineage(root: HTMLElement): LineageShare | null {
  const rootNode = root.querySelector('.lineage-root-node')
  if (!rootNode) return null
  const generations: SharePerson[][] = []
  root.querySelectorAll<HTMLElement>('.lineage-expand-tree .lineage-expand-node').forEach((node) => {
    const name = textOf(node, '.lineage-expand-copy strong')
    if (!name) return
    let depth = 0
    for (let parent = node.parentElement; parent && !parent.classList.contains('lineage-expand-tree'); parent = parent.parentElement) {
      if (parent.classList.contains('lineage-expand-households')) depth += 1
    }
    (generations[depth] ??= []).push({ id: node.dataset.personId, gender: node.dataset.gender || null, name })
  })
  return {
    root: { ...personOf(rootNode), gender: 'male' },
    lineage: textOf(rootNode, 'em'),
    spouses: [...root.querySelectorAll('.lineage-root-spouses .lineage-spouse-rail button strong')].map((item) => item.textContent?.trim() ?? '').filter(Boolean),
    stats: [...root.querySelectorAll('.lineage-root-stats span')].map((item) => ({ value: textOf(item, 'b'), label: textOf(item, 'small') })),
    path: [...root.querySelectorAll('.lineage-focus-path button')].map((item) => personOf(item)),
    branches: [...root.querySelectorAll<HTMLElement>('.lineage-branch-strip > button')].map((item) => ({ ...personOf(item), name: item.dataset.personName || textOf(item, 'strong') })),
    generations: generations.filter(Boolean),
  }
}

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
        const ready = section?.querySelector('.lineage-hierarchy, .kinship-map')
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
    const hierarchy = section.querySelector<HTMLElement>('.lineage-hierarchy')
    const mode: Mode = hierarchy ? 'lineage' : 'network'
    if (mode === 'lineage') {
      const lineage = readLineage(hierarchy!)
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
