import { buildGraph, extendedKinOf, kinOf, type Kin, type KinGraph, type Tie } from './kinship'
import { haveIndex, indexedPerson, peopleReady, peopleVersion } from './peopleIndex'
import { PENDING_CHANGED, shown } from './pending'
import { readSaved, save } from './savedData'
import { supabase } from './supabase'

/**
 * The recorded ties between people, kept on the device next to the list of names. A person's relatives are then worked out here at
 * once, instead of by the database, which takes many seconds for it on a busy minute.
 */
const STORE = 'ties-1'
const PAGE = 1000
const FRESH_MS = 3 * 60_000
const AFTER_FAILURE_MS = 15_000
const TYPES = ['parent', 'child', 'spouse', 'sibling', 'guardian', 'other']

let ties: Tie[] | null = null
let graph: { of: Tie[]; version: number; value: KinGraph } | null = null
let renewedAt = 0
let failedAt = 0
let renewing: Promise<void> | null = null
let changed = 0

/** Ids are long and each one comes back many times, so they are written down once. */
type Saved = { ids: string[]; rows: [number, number, number, string?][] }

function current(): Tie[] | null {
  if (ties) return ties
  const saved = readSaved<Saved>(STORE)
  if (!Array.isArray(saved?.ids) || !Array.isArray(saved?.rows) || !saved.rows.length) return null
  ties = saved.rows.map(([source, target, type, notes]) => ({ source: saved.ids[source], target: saved.ids[target], type: TYPES[type], notes: notes ?? null }))
  return ties
}

type Row = { source_person_id: string; target_person_id: string; relation_type: string; notes: string | null; status: string }
async function page(from: number): Promise<Row[]> {
  const { data, error } = await supabase!.from('person_relationships').select('source_person_id,target_person_id,relation_type,notes,status').or(shown()).order('id').range(from, from + PAGE - 1)
  if (error) throw error
  return (data ?? []) as Row[]
}

async function renew() {
  const asked = changed
  try {
    const rows = new Map<string, Row>()
    // The pages that were there last time come together; whatever was added since follows.
    const likely = Math.max(1, Math.ceil((current()?.length ?? 1) / PAGE))
    let last = 0
    for (const part of await Promise.all(Array.from({ length: likely }, (_, index) => page(index * PAGE)))) { last = part.length; part.forEach((row) => rows.set(`${row.source_person_id}${row.target_person_id}${row.relation_type}`, row)) }
    for (let from = likely * PAGE; last === PAGE; from += PAGE) { const part = await page(from); last = part.length; part.forEach((row) => rows.set(`${row.source_person_id}${row.target_person_id}${row.relation_type}`, row)) }
    const list = [...rows.values()].filter((row) => TYPES.includes(row.relation_type))
    if (!list.length) throw new Error('no ties in the answer')
    ties = list.map((row) => ({ source: row.source_person_id, target: row.target_person_id, type: row.relation_type, notes: row.notes }))
    // Something sent meanwhile may not be in what was read.
    renewedAt = asked === changed ? Date.now() : 0
    const at = new Map<string, number>()
    const place = (id: string) => { let index = at.get(id); if (index === undefined) { index = at.size; at.set(id, index) } return index }
    const saved = list.filter((row) => row.status === 'approved').map((row) => { const line: Saved['rows'][number] = [place(row.source_person_id), place(row.target_person_id), TYPES.indexOf(row.relation_type)]; if (row.notes) line.push(row.notes); return line })
    save(STORE, { ids: [...at.keys()], rows: saved })
  } catch (error) {
    console.error('ties not loaded', error)
    failedAt = Date.now()
  }
}

const renewSoon = () => { changed += 1; renewedAt = 0; failedAt = 0 }
if (typeof window !== 'undefined') {
  window.addEventListener('sila:sent', renewSoon)
  window.addEventListener(PENDING_CHANGED, renewSoon)
}

const stale = () => Date.now() - renewedAt > FRESH_MS
async function tiesReady(wait: boolean) {
  if (!supabase) return
  if (stale() && Date.now() - failedAt > AFTER_FAILURE_MS) renewing ??= renew().finally(() => { renewing = null })
  if (renewing && (wait || !current())) await renewing
}

function graphNow(): KinGraph | null {
  const list = current()
  if (!list || !haveIndex()) return null
  if (graph?.of !== list || graph.version !== peopleVersion()) graph = { of: list, version: peopleVersion(), value: buildGraph(list, indexedPerson) }
  return graph.value
}

/** What this device already knows, at once; null when it does not know this person. */
export function kinNow(id: string, extended = false): Kin[] | null {
  const now = graphNow()
  return now && indexedPerson(id) ? (extended ? extendedKinOf : kinOf)(now, id) : null
}

/** The same after making sure that it is recent. Null: this device has no record of its own yet and could not get one. */
export async function kinFresh(id: string, extended = false): Promise<Kin[] | null> {
  await Promise.all([peopleReady(true), tiesReady(true)])
  return kinNow(id, extended)
}

/** Has both lists on the device before anyone opens a person. */
export const warmKin = () => Promise.all([peopleReady(), tiesReady(false)]).then((): void => undefined)
