import { shown } from './pending'
import { supabase } from './supabase'
import { rememberPeople } from './profileData'
import { readSaved, save } from './savedData'

type RelatedFamily = { name?: string } | { name?: string }[] | null

export type DirectoryPerson = {
  id: string
  full_name: string
  gender: 'male' | 'female' | null
  birth_year: number | null
  is_deceased: boolean
  death_date: string | null
  is_verified: boolean
  description: string | null
  status: 'pending' | 'approved' | 'rejected'
  family_id: string | null
  family_name?: string | null
  families?: RelatedFamily
  created_by: string
  created_at: string
}

export type DirectoryHousehold = {
  household_id: string
  display_name: string
  husband_person_id: string
  husband_name: string
  spouse_count: number
  child_count: number
  spouse_names: string[]
  lineage_name: string | null
  branch_name: string | null
  total_count: number
}

export type PeoplePage = { rows: DirectoryPerson[]; count: number | null; hasMore: boolean }
export type HouseholdPage = { rows: DirectoryHousehold[]; count: number | null; hasMore: boolean }

const PEOPLE_PAGE = 12
// The database does the same work for 8 families as for 50 (its limit), so ask for 50 at once.
const HOUSEHOLD_PAGE = 50
const CACHE_TTL = 45_000
const LATER_PAGES_TTL = 5 * 60_000
const peopleCache = new Map<string, PeoplePage & { savedAt: number }>()
const householdCache = new Map<string, HouseholdPage & { savedAt: number }>()

function cacheKey(term: string, page: number, scope = 'all') {
  return `${term.trim().toLocaleLowerCase('ar')}::${page}::${scope}`
}

function normalizePerson(item: Record<string, unknown>): DirectoryPerson {
  return {
    id: String(item.id ?? ''),
    full_name: String(item.full_name ?? ''),
    gender: item.gender === 'male' || item.gender === 'female' ? item.gender : null,
    birth_year: typeof item.birth_year === 'number' ? item.birth_year : null,
    is_deceased: Boolean(item.is_deceased),
    death_date: typeof item.death_date === 'string' ? item.death_date : null,
    is_verified: Boolean(item.is_verified),
    description: typeof item.description === 'string' ? item.description : null,
    status: item.status === 'pending' || item.status === 'rejected' ? item.status : 'approved',
    family_id: typeof item.family_id === 'string' ? item.family_id : null,
    family_name: typeof item.family_name === 'string' ? item.family_name : null,
    families: (item.families as RelatedFamily | undefined) ?? null,
    created_by: String(item.created_by ?? ''),
    created_at: String(item.created_at ?? ''),
  }
}

function normalizeHousehold(item: Record<string, unknown>): DirectoryHousehold {
  return {
    household_id: String(item.household_id ?? ''),
    display_name: String(item.display_name ?? ''),
    husband_person_id: String(item.husband_person_id ?? ''),
    husband_name: String(item.husband_name ?? ''),
    spouse_count: Number(item.spouse_count ?? 0) || 0,
    child_count: Number(item.child_count ?? 0) || 0,
    spouse_names: Array.isArray(item.spouse_names) ? item.spouse_names.map(String) : [],
    lineage_name: typeof item.lineage_name === 'string' ? item.lineage_name : null,
    branch_name: typeof item.branch_name === 'string' ? item.branch_name : null,
    total_count: Number(item.total_count ?? 0) || 0,
  }
}

function hasNextPage(receivedLength: number, count: number | null, from: number) {
  return receivedLength > PEOPLE_PAGE || (count != null && from + PEOPLE_PAGE < count)
}

export async function fetchPeoplePage(page: number, queryTerm: string, photoOnly = false, forceFresh = false): Promise<PeoplePage> {
  if (!supabase) return { rows: [], count: null, hasMore: false }
  const key = cacheKey(queryTerm, page, photoOnly ? 'photo' : 'all')
  const cached = peopleCache.get(key)
  if (!forceFresh && cached && Date.now() - cached.savedAt < (page ? LATER_PAGES_TTL : CACHE_TTL)) return cached

  const pending = pendingPeople.get(key)
  if (pending) return pending
  const request = requestPeoplePage(key, page, queryTerm, photoOnly).finally(() => pendingPeople.delete(key))
  pendingPeople.set(key, request)
  return request
}

const pendingPeople = new Map<string, Promise<PeoplePage>>()

async function requestPeoplePage(key: string, page: number, queryTerm: string, photoOnly: boolean): Promise<PeoplePage> {
  if (!supabase) return { rows: [], count: null, hasMore: false }
  const from = page * PEOPLE_PAGE
  const normalizedTerm = queryTerm.trim()

  // Preserve the smart Arabic-name RPC for the normal directory. When the
  // photo filter is active we query people directly so pagination/counts are
  // calculated by the database against photo_url rather than filtered in UI.
  if (normalizedTerm && !photoOnly) {
    const smart = await supabase.rpc('search_directory_people', { p_query: normalizedTerm, p_limit: PEOPLE_PAGE + 1, p_offset: from })
    if (!smart.error) {
      const received = (smart.data ?? []).map((item: unknown) => normalizePerson(item as Record<string, unknown>))
      const value: PeoplePage = { rows: received.slice(0, PEOPLE_PAGE), count: null, hasMore: received.length > PEOPLE_PAGE }
      keepPeople(key, value)
      return value
    }
  }

  const to = from + PEOPLE_PAGE
  let query = supabase
    .from('people')
    .select('id,full_name,gender,birth_year,is_deceased,death_date,is_verified,description,status,family_id,created_by,created_at,families(name)', { count: 'planned' })
    .or(shown())
  if (photoOnly) query = query.not('photo_url', 'is', null)
  if (normalizedTerm) query = query.ilike('full_name', `%${normalizedTerm}%`)
  const result = await query.order(normalizedTerm ? 'full_name' : 'created_at', { ascending: Boolean(normalizedTerm) }).range(from, to)

  if (result.error) {
    let fallback = supabase
      .from('people')
      .select('id,full_name,gender,birth_year,is_deceased,death_date,description,status,family_id,created_by,created_at', { count: 'planned' })
      .or(shown())
    if (photoOnly) fallback = fallback.not('photo_url', 'is', null)
    if (normalizedTerm) fallback = fallback.ilike('full_name', `%${normalizedTerm}%`)
    const fallbackResult = await fallback.order(normalizedTerm ? 'full_name' : 'created_at', { ascending: Boolean(normalizedTerm) }).range(from, to)
    if (fallbackResult.error) throw fallbackResult.error
    const received = (fallbackResult.data ?? []).map((item) => normalizePerson(item as unknown as Record<string, unknown>))
    const value: PeoplePage = { rows: received.slice(0, PEOPLE_PAGE), count: fallbackResult.count ?? null, hasMore: hasNextPage(received.length, fallbackResult.count ?? null, from) }
    keepPeople(key, value)
    return value
  }

  const received = (result.data ?? []).map((item) => normalizePerson(item as unknown as Record<string, unknown>))
  const value: PeoplePage = { rows: received.slice(0, PEOPLE_PAGE), count: result.count ?? null, hasMore: hasNextPage(received.length, result.count ?? null, from) }
  keepPeople(key, value)
  return value
}

export async function fetchHouseholdPage(page: number, queryTerm: string, forceFresh = false): Promise<HouseholdPage> {
  if (!supabase) return { rows: [], count: null, hasMore: false }
  const key = cacheKey(queryTerm, page)
  const cached = householdCache.get(key)
  if (!forceFresh && cached && Date.now() - cached.savedAt < (page ? LATER_PAGES_TTL : CACHE_TTL)) return cached

  const pending = pendingHouseholds.get(key)
  if (pending) return pending
  const request = requestHouseholdPage(key, page, queryTerm).finally(() => pendingHouseholds.delete(key))
  pendingHouseholds.set(key, request)
  return request
}

/** Home and the directory often ask for the same page together; they share one request. */
const pendingHouseholds = new Map<string, Promise<HouseholdPage>>()

async function requestHouseholdPage(key: string, page: number, queryTerm: string): Promise<HouseholdPage> {
  if (!supabase) return { rows: [], count: null, hasMore: false }
  const from = page * HOUSEHOLD_PAGE
  const { data, error } = await supabase.rpc('list_households_v1', {
    p_query: queryTerm.trim() || null,
    p_limit: HOUSEHOLD_PAGE,
    p_offset: from,
  })
  if (error) throw error
  const received = (data ?? []).map((item: unknown) => normalizeHousehold(item as Record<string, unknown>))
  const count = received[0]?.total_count ?? (page === 0 ? 0 : null)
  const value: HouseholdPage = {
    rows: received,
    count,
    hasMore: count != null && from + HOUSEHOLD_PAGE < count,
  }
  keepHouseholds(key, value)
  return value
}

const FIRST_PEOPLE = cacheKey('', 0, 'all')
const FIRST_HOUSEHOLDS = cacheKey('', 0)

function keepPeople(key: string, value: PeoplePage) {
  peopleCache.set(key, { ...value, savedAt: Date.now() })
  rememberPeople(value.rows.map((row) => ({ id: row.id, name: row.full_name, gender: row.gender })))
  if (key === FIRST_PEOPLE) save('people', value)
}

function keepHouseholds(key: string, value: HouseholdPage) {
  householdCache.set(key, { ...value, savedAt: Date.now() })
  rememberPeople(value.rows.map((row) => ({ id: row.husband_person_id, name: row.husband_name, gender: 'male' })))
  if (key === FIRST_HOUSEHOLDS) save('households-50', value)
}

/** First page already known on this device, whatever its age. */
export function knownPeople(term: string, photoOnly: boolean): PeoplePage | null {
  const key = cacheKey(term, 0, photoOnly ? 'photo' : 'all')
  return peopleCache.get(key) ?? (key === FIRST_PEOPLE ? readSaved<PeoplePage>('people') : null)
}

export function knownHouseholds(term: string): HouseholdPage | null {
  const key = cacheKey(term, 0)
  return householdCache.get(key) ?? (key === FIRST_HOUSEHOLDS ? readSaved<HouseholdPage>('households-50') : null)
}

