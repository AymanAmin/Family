import { withEdits } from './pending'
import { kinFresh } from './kinIndex'
import type { Kin } from './kinship'
import { supabase } from './supabase'

/**
 * Fast profiles. Three layers, in the order a screen uses them:
 * 1. `known`: the last answer seen on this device, drawn at once.
 * 2. `prefetch…`: requests started the moment a finger lands on a card, before the tap completes.
 * 3. `load…`: the current answer, always requested, replacing the first when it arrives.
 * Only approved, public answers are kept.
 */
const STORE = 'sila-profile:1:'
const INDEX = `${STORE}index`
const MAX_KEPT = 90
const PREFETCH_LIFE = 10_000

const memory = new Map<string, unknown>()

export function known<T>(key: string): T | null {
  if (memory.has(key)) return memory.get(key) as T
  try {
    const raw = window.localStorage.getItem(STORE + key)
    if (!raw) return null
    const value = JSON.parse(raw) as T
    memory.set(key, value)
    return value
  } catch {
    return null
  }
}

export function keep(key: string, value: unknown) {
  memory.set(key, value)
  try {
    const order = (JSON.parse(window.localStorage.getItem(INDEX) ?? '[]') as string[]).filter((item) => item !== key)
    order.push(key)
    while (order.length > MAX_KEPT) window.localStorage.removeItem(STORE + order.shift())
    window.localStorage.setItem(STORE + key, JSON.stringify(value))
    window.localStorage.setItem(INDEX, JSON.stringify(order))
  } catch {
    // Storage full or blocked: memory still serves this session.
  }
}

export type KnownPerson = { name: string; gender: 'male' | 'female' | null }
const names = new Map<string, KnownPerson>()

/** Remembers who is on screen, so tapping a name can open its page before the record arrives. */
export function rememberPeople(rows: Array<{ id?: string | null; name?: string | null; gender?: string | null }>) {
  for (const row of rows) {
    if (row.id && row.name) names.set(row.id, { name: row.name, gender: row.gender === 'male' || row.gender === 'female' ? row.gender : null })
  }
}
export const knownPersonName = (id: string) => names.get(id) ?? null

type Early = { at: number; answer: Promise<unknown> }
const early = new Map<string, Early>()

/** Uses the request started on touch when there is one; it serves once, so later reloads are always current. */
function take<T>(key: string, request: () => Promise<T>): Promise<T> {
  const started = early.get(key)
  early.delete(key)
  return started && Date.now() - started.at < PREFETCH_LIFE ? started.answer as Promise<T> : request()
}

function begin(key: string, request: () => Promise<unknown>) {
  const started = early.get(key)
  if (started && Date.now() - started.at < PREFETCH_LIFE) return
  const answer = request()
  answer.catch((): void => undefined)
  early.set(key, { at: Date.now(), answer })
}

const requestPerson = async (id: string) => { const answer = await supabase!.from('people')
  .select('id,full_name,gender,birth_year,is_deceased,death_date,description,status,family_id,created_by,created_at,families(name)')
  .eq('id', id).maybeSingle(); return { ...answer, data: withEdits('people', answer.data) } }

/** Worked out on the device; only a first visit that could not get the lists asks the database for this one person. */
const requestKinship = async (id: string, extended = false): Promise<{ data: Kin[] | null; error: { message: string } | null }> => {
  const here = await kinFresh(id, extended)
  return here ? { data: here, error: null } : supabase!.rpc(extended ? 'get_person_extended_kinship' : 'get_person_kinship', { p_person_id: id })
}
export const loadExtendedKinship = (id: string) => requestKinship(id, true)

const requestHousehold = async (id: string) => {
  const [person, households, context, descendants] = await Promise.all([
    supabase!.from('people').select('id,full_name,gender,birth_year,is_deceased,description').eq('id', id).maybeSingle(),
    supabase!.rpc('get_lineage_households_v2', { p_person_id: id }),
    supabase!.rpc('get_person_lineage_context', { p_person_id: id }),
    supabase!.rpc('get_lineage_descendants', { p_ancestor_person_id: id, p_max_depth: 8 }),
  ])
  return { person: { ...person, data: withEdits('people', person.data) }, households, context, descendants }
}

export const loadPerson = (id: string) => take(`person:${id}`, () => requestPerson(id))
export const loadKinship = (id: string) => take(`kin:${id}`, () => requestKinship(id))
export const loadHousehold = (id: string) => take(`house:${id}`, () => requestHousehold(id))

/** Starts loading what a card leads to as soon as it is touched. Scrolling cancels it. */
export function installTouchPrefetch() {
  if (!supabase) return
  let timer = 0
  const cancel = () => window.clearTimeout(timer)
  document.addEventListener('pointerdown', (event) => {
    cancel()
    const card = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-person-id]') : null
    const id = card?.dataset.personId
    if (!id) return
    timer = window.setTimeout(() => {
      if (card.classList.contains('house-card')) begin(`house:${id}`, () => requestHousehold(id))
      else {
        begin(`person:${id}`, () => requestPerson(id))
        begin(`kin:${id}`, () => requestKinship(id))
      }
    }, 45)
  }, { passive: true })
  document.addEventListener('pointercancel', cancel, { passive: true })
  window.addEventListener('scroll', cancel, { passive: true, capture: true })
}
