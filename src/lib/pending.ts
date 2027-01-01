import { useSyncExternalStore } from 'react'
import { authStorageKey, supabase } from './supabase'

/**
 * What the signed-in member sent and is still waiting for review. He sees it in its own place, marked; nobody else does, and the
 * database enforces that. Here we only know which records to mark, and lay his waiting corrections over the records he reads.
 */
type Row = Record<string, unknown>
type Waiting = { people: string[]; ties: [string, string][]; events: string[]; edits: { type: 'people' | 'events'; id: string; data: Row }[]; photos: { id: string; image: string | null }[] }
const NONE: Waiting = { people: [], ties: [], events: [], edits: [], photos: [] }
export const PENDING_CHANGED = 'sila:pending-changed'

let mine = ''
try { mine = (JSON.parse(localStorage.getItem(authStorageKey) ?? 'null') as { user?: { id?: string } } | null)?.user?.id ?? '' } catch { /* signed out */ }
let waiting = NONE
let photos = new Map<string, string>()
const listeners = new Set<() => void>()

/** PostgREST filter: what everyone sees, plus the reader's own waiting records. */
export const shown = () => mine ? `status.eq.approved,and(status.eq.pending,created_by.eq.${mine})` : 'status.eq.approved'
export const isMine = (row: { status?: string | null; created_by?: string | null }) => row.status === 'approved' || (row.status === 'pending' && Boolean(mine) && row.created_by === mine)

export function withEdits<T extends { id: string } | null>(type: 'people' | 'events', row: T): T {
  const edit = row && waiting.edits.find((item) => item.type === type && item.id === row.id)
  if (!row || !edit) return row
  const next: Row = { ...row }
  for (const [key, value] of Object.entries(edit.data)) if (key in next && key !== 'family_id') next[key] = value === '' ? null : key === 'birth_year' && value !== null ? Number(value) : value
  return next as T
}
export const pendingPhoto = (id: string) => photos.get(id) ?? null

const TAG = 'قيد المراجعة'
function mark() {
  let style = document.getElementById('sila-pending')
  if (!style) { style = document.createElement('style'); style.id = 'sila-pending'; document.head.append(style) }
  const cards = waiting.people.filter((id) => /^[0-9a-f-]{36}$/.test(id)).map((id) => `[data-person-id="${id}"]`).join()
  style.textContent = cards ? `:where(${cards}){position:relative}:is(${cards})::after{content:"${TAG}"}` : ''
}

async function picture(image: string) {
  try { return URL.createObjectURL(await (async () => { const [head, body] = image.split(','); const bytes = Uint8Array.from(atob(body), (letter) => letter.charCodeAt(0)); return new Blob([bytes], { type: head.slice(5).split(';')[0] }) })()) } catch { return null }
}

let turn = 0
export async function refreshPending() {
  const now = ++turn
  let next = NONE
  if (mine) {
    const { data, error } = await supabase!.rpc('my_pending_v1')
    if (error) { console.error('waiting requests not loaded', error); return }
    next = { ...NONE, ...(data as Partial<Waiting> | null) }
    if (!Array.isArray(next.people) || !Array.isArray(next.edits) || !Array.isArray(next.events) || !Array.isArray(next.ties) || !Array.isArray(next.photos)) return
  }
  if (now !== turn || JSON.stringify(next) === JSON.stringify(waiting)) return
  const pictures = new Map<string, string>()
  for (const item of next.photos) { const url = item.image ? await picture(item.image) : null; if (url) pictures.set(item.id, url) }
  if (now !== turn) return
  photos.forEach((url) => URL.revokeObjectURL(url))
  photos = pictures
  waiting = next
  mark()
  listeners.forEach((listener) => listener())
  window.dispatchEvent(new Event(PENDING_CHANGED))
}

/** What was kept on this device may hold the last person's waiting records. */
function forget() {
  try { for (const key of Object.keys(localStorage)) if (key.startsWith('sila-profile:') || key.startsWith('sila-data:')) localStorage.removeItem(key) } catch { /* nothing kept */ }
}

export function installPending() {
  if (!supabase) return
  supabase.auth.onAuthStateChange((event, session) => {
    const next = session?.user.id ?? ''
    if (next === mine && event !== 'INITIAL_SESSION') return
    const had = mine && next !== mine && (waiting.people.length || waiting.edits.length || waiting.events.length || waiting.ties.length)
    mine = next
    if (had) { forget(); if (!next) window.setTimeout(() => window.location.reload(), 300) }
    window.setTimeout(() => { void refreshPending() }, 0)
  })
  let timer = 0
  const soon = () => { window.clearTimeout(timer); timer = window.setTimeout(() => { void refreshPending() }, 250) }
  window.addEventListener('sila:sent', soon)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && mine) soon() })
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const usePending = () => useSyncExternalStore(subscribe, () => waiting, () => NONE)
