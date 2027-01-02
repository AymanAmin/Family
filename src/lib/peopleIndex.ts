import { normalizeArabicSearch } from './arabicSearch'
import { PENDING_CHANGED, shown, withEdits } from './pending'
import { readSaved, save } from './savedData'
import { supabase } from './supabase'

/**
 * Everyone in the directory, kept on the device: names and the few facts a card shows, all of them already public.
 * Searching and filtering happen here, letter by letter, without asking the database anything. The list is renewed behind the
 * reader every few minutes, and at once after he adds or changes something.
 */
export type IndexedPerson = {
  id: string; full_name: string; gender: 'male' | 'female' | null; birth_year: number | null; is_deceased: boolean; is_verified: boolean
  area_name: string | null; photo_url: string | null; status: 'approved' | 'pending'; created_by: string; created_at: string
}
type Entry = { person: IndexedPerson; text: string; words: string[]; grams?: Set<string> }

const COLUMNS = ['id', 'full_name', 'gender', 'birth_year', 'is_deceased', 'is_verified', 'area_name', 'photo_url', 'status', 'created_by', 'created_at'] as const
const STORE = 'people-index-1'
const PAGE = 1000
const FRESH_MS = 3 * 60_000
const AFTER_FAILURE_MS = 15_000

let entries: Entry[] | null = null
let renewedAt = 0
let failedAt = 0
let renewing: Promise<boolean> | null = null
let version = 0
let byId = new Map<string, IndexedPerson>()

/** As the database compares names, and «عبد الله» the same as «عبدالله». */
const plain = (name: string) => normalizeArabicSearch(name).replace(/(^| )عبد (?=ال)/gu, '$1عبد')

function adopt(people: IndexedPerson[]) {
  entries = people.map((row) => { const person = withEdits('people', row); const text = plain(person.full_name); return { person, text, words: text.split(' ') } })
  byId = new Map(entries.map(({ person }) => [person.id, person]))
  version += 1
}

/** From the last visit, if there is nothing newer yet. */
function current(): Entry[] | null {
  if (entries) return entries
  const saved = readSaved<unknown[][]>(STORE)
  if (!Array.isArray(saved) || !saved.length) return null
  adopt(saved.map((row) => Object.fromEntries(COLUMNS.map((column, index) => [column, row[index]])) as unknown as IndexedPerson))
  return entries
}

export const haveIndex = () => Boolean(current())
export const indexedPerson = (id: string) => byId.get(id)
export const peopleVersion = () => version

async function renew(): Promise<boolean> {
  const people = new Map<string, IndexedPerson>()
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase!.from('people').select(COLUMNS.join()).or(shown()).is('archived_at', null).order('id').range(from, from + PAGE - 1)
    if (error) { console.error('people not loaded', error); failedAt = Date.now(); return false }
    const rows = (data ?? []) as unknown as IndexedPerson[]
    rows.forEach((row) => people.set(row.id, row))
    if (rows.length < PAGE) break
  }
  adopt([...people.values()])
  renewedAt = Date.now()
  save(STORE, [...people.values()].filter((row) => row.status === 'approved').map((row) => COLUMNS.map((column) => row[column])))
  return true
}

/** True when there is a list to search. Waits for a newer one only when asked to, or when there is none at all. */
export async function peopleReady(wait = false): Promise<boolean> {
  if (!supabase) return false
  const have = current()
  const now = Date.now()
  if (now - renewedAt > FRESH_MS && now - failedAt > AFTER_FAILURE_MS) renewing ??= renew().catch((): boolean => { failedAt = Date.now(); return false }).finally(() => { renewing = null })
  if (renewing && (!have || wait)) await renewing
  return Boolean(current())
}

const renewSoon = () => { renewedAt = 0; failedAt = 0 }
let photosTrusted = true
if (typeof window !== 'undefined') {
  window.addEventListener('sila:sent', renewSoon)
  window.addEventListener(PENDING_CHANGED, () => { renewSoon(); if (entries) adopt(entries.map(({ person }) => person)) })
  window.addEventListener('sila:person-photo-updated', () => { renewSoon(); photosTrusted = false })
}

/** His face, when the list is recent enough to say; `undefined` means: ask. */
export function indexedPhoto(id: string): string | null | undefined {
  if (!photosTrusted || Date.now() - renewedAt > 2 * FRESH_MS) return undefined
  const person = byId.get(id)
  return person ? person.photo_url : undefined
}

function gramsOf(words: string[]) {
  const grams = new Set<string>()
  for (const word of words) { const padded = `  ${word} `; for (let index = 0; index < padded.length - 2; index += 1) grams.add(padded.slice(index, index + 3)) }
  return grams
}
function closeness(entry: Entry, wanted: Set<string>) {
  const grams = entry.grams ??= gramsOf(entry.words)
  let common = 0
  wanted.forEach((gram) => { if (grams.has(gram)) common += 1 })
  return common / (grams.size + wanted.size - common || 1)
}

/** 0 the very name, 1 begins with it, 2 his own name and his fathers' in order, 3 the words somewhere in the name, 4 letters inside it, 9 no. */
function rank(entry: Entry, query: string, asked: string[]) {
  if (entry.text === query) return 0
  if (entry.text.startsWith(query)) return 1
  let at = 0
  let inOrder = entry.words[0].startsWith(asked[0])
  for (const word of asked) { while (at < entry.words.length && !entry.words[at].startsWith(word)) at += 1; if (at === entry.words.length) { inOrder = false; break } at += 1 }
  if (inOrder) return 2
  if (asked.every((word) => entry.words.some((own) => own.startsWith(word)))) return 3
  return entry.text.includes(query) ? 4 : 9
}

const ALIKE = 0.34
const ENOUGH = 5
const byName = new Intl.Collator('ar')

/** Best first. Names that are only alike (a slip of the finger) come in when hardly anything else does. */
export function searchIndex(term: string, keep: (person: IndexedPerson) => boolean = () => true): IndexedPerson[] {
  const list = (current() ?? []).filter(({ person }) => keep(person))
  const query = plain(term)
  if (!query) return list.map(({ person }) => person).sort((a, b) => b.created_at.localeCompare(a.created_at) || byName.compare(a.full_name, b.full_name))
  const asked = query.split(' ')
  const wanted = gramsOf(asked)
  const found: { person: IndexedPerson; rank: number; close: number }[] = []
  const rest: Entry[] = []
  for (const entry of list) { const place = rank(entry, query, asked); if (place < 9) found.push({ person: entry.person, rank: place, close: closeness(entry, wanted) }); else rest.push(entry) }
  if (found.length < ENOUGH) for (const entry of rest) { const close = closeness(entry, wanted); if (close >= ALIKE) found.push({ person: entry.person, rank: 9, close }) }
  return found.sort((a, b) => a.rank - b.rank || b.close - a.close || byName.compare(a.person.full_name, b.person.full_name)).map(({ person }) => person)
}
export const sortByName = (people: IndexedPerson[]) => [...people].sort((a, b) => byName.compare(a.full_name, b.full_name))

type Found = { id: string; full_name: string; gender: string | null; birth_year: number | null; is_verified?: boolean }
/** For the boxes where a name is chosen. Asks the database only while this device has no list yet and cannot get one. */
export async function findPeople(term: string, { limit = 20, exclude, gender, prefix = false }: { limit?: number; exclude?: string | null; gender?: 'male' | 'female' | null; prefix?: boolean } = {}): Promise<Found[] | null> {
  if (await peopleReady()) {
    const query = plain(term)
    const found = searchIndex(term, (person) => person.id !== exclude && (!gender || person.gender === gender))
    return (prefix ? found.filter((person) => plain(person.full_name).split(' ')[0].startsWith(query.split(' ')[0])) : found).slice(0, limit)
  }
  const { data, error } = await supabase!.rpc('search_people_names_v2', { p_query: term.trim(), p_limit: Math.min(limit, 20), p_exclude_id: exclude || null, p_gender: gender || null, p_prefix: prefix })
  if (error) { console.error('names not searched', error); return null }
  return (data ?? []) as Found[]
}
