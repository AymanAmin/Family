import releases from '../whats-new.json'
import type { HeritageIconName } from './heritage'
import { openOverlay } from './overlayPage'

export type NewsItem = { title: string; text: string; icon: HeritageIconName; open?: string; action?: string }
export type Release = { id: number; date: string; items: NewsItem[] }

export const NEW_PARAM = 'new'
/** Newest first. To announce something, add an entry at the top of src/whats-new.json with a higher id. */
export const allReleases = releases as Release[]
const latest = allReleases[0]?.id ?? 0

export const openWhatsNew = () => openOverlay(NEW_PARAM, '1')

/** What a freshly published page announces that this build does not have. */
export function newerThanThisBuild(page: Document): NewsItem[] {
  try {
    const published = JSON.parse(page.getElementById('whats-new')?.textContent ?? '[]') as Release[]
    return published.filter((release) => release.id > latest).flatMap((release) => release.items).filter((item) => typeof item.title === 'string')
  } catch { return [] }
}

const SEEN = 'sila:whats-new-seen'
// Read at start-up, before this visit is recorded: a first-time visitor has nothing to compare with.
const visitedBefore = (() => { try { return localStorage.getItem('sila_visitor_key') !== null } catch { return false } })()

export function markSeen() { try { localStorage.setItem(SEEN, String(latest)) } catch { /* shows again next time */ } }

/** Releases this person has not been told about. Nothing for someone new to the app. */
export function unseenReleases(): Release[] {
  try {
    const seen = localStorage.getItem(SEEN)
    if (seen === null && !visitedBefore) { markSeen(); return [] }
    return allReleases.filter((release) => release.id > Number(seen ?? 0))
  } catch { return [] }
}
