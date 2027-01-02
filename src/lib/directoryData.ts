import { supabase } from './supabase'
import { rememberPeople } from './profileData'
import { haveIndex, peopleReady, searchIndex, sortByName } from './peopleIndex'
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
  area_name?: string | null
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

export type DirectoryFilters = { area?: string; no_area?: boolean; gender?: 'male' | 'female'; life?: 'alive' | 'dead'; photo?: boolean; verified?: boolean; sort?: 'name' }
export type AreaCount = { name: string; count: number }
export type PeoplePage = { rows: DirectoryPerson[]; count: number | null; hasMore: boolean; areas: AreaCount[]; noArea: number }
export type HouseholdPage = { rows: DirectoryHousehold[]; count: number | null; hasMore: boolean }

const PEOPLE_PAGE = 24
// The database does the same work for 8 families as for 50 (its limit), so ask for 50 at once.
const HOUSEHOLD_PAGE = 50
// The heaviest list there is, and it changes a few times a day. What the reader sends himself clears it below.
const CACHE_TTL = 10 * 60_000
const householdCache = new Map<string, HouseholdPage & { savedAt: number }>()
if (typeof window !== 'undefined') window.addEventListener('sila:sent', () => householdCache.clear())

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
    area_name: typeof item.area_name === 'string' ? item.area_name : null,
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

const NOTHING: PeoplePage = { rows: [], count: null, hasMore: false, areas: [], noArea: 0 }

/** A page out of the list on this device; nothing is asked. */
function localPage(page: number, term: string, filters: DirectoryFilters): PeoplePage {
  const all = searchIndex(term, (person) => (!filters.gender || person.gender === filters.gender) && (!filters.life || person.is_deceased === (filters.life === 'dead')) && (!filters.photo || Boolean(person.photo_url)) && (!filters.verified || person.is_verified))
  const counts = new Map<string, number>()
  let noArea = 0
  for (const person of all) if (person.area_name) counts.set(person.area_name, (counts.get(person.area_name) ?? 0) + 1); else noArea += 1
  const chosen = all.filter((person) => (!filters.area || person.area_name === filters.area) && (!filters.no_area || !person.area_name))
  const list = filters.sort === 'name' ? sortByName(chosen) : chosen
  const from = page * PEOPLE_PAGE
  const rows = list.slice(from, from + PEOPLE_PAGE)
  rememberPeople(rows.map((row) => ({ id: row.id, name: row.full_name, gender: row.gender })))
  return {
    rows: rows.map((row) => normalizePerson(row as unknown as Record<string, unknown>)), count: list.length, hasMore: from + PEOPLE_PAGE < list.length, noArea,
    areas: [...counts].map(([name, count]) => ({ name, count })).sort((x, y) => y.count - x.count || x.name.localeCompare(y.name, 'ar')),
  }
}

export async function fetchPeoplePage(page: number, queryTerm: string, filters: DirectoryFilters = {}, forceFresh = false): Promise<PeoplePage> {
  if (!supabase) return NOTHING
  // Only this device's very first visit, with no answer for the list, still goes to the database page by page.
  if (await peopleReady(forceFresh)) return localPage(page, queryTerm, filters)
  return requestPeoplePage(page, queryTerm, filters)
}

async function requestPeoplePage(page: number, queryTerm: string, filters: DirectoryFilters): Promise<PeoplePage> {
  const from = page * PEOPLE_PAGE
  const { data, error } = await supabase!.rpc('get_directory_v1', { p_query: queryTerm.trim() || null, p_filters: filters, p_limit: PEOPLE_PAGE, p_offset: from })
  const answer = data as { total?: number; rows?: Record<string, unknown>[]; areas?: AreaCount[]; no_area?: number } | null
  if (error || !answer || !Array.isArray(answer.rows)) { console.error('directory not loaded', error); throw new Error('تعذر تحميل الدليل. تأكد من الاتصال وحاول مرة أخرى.') }
  const count = Number(answer.total ?? 0)
  return { rows: answer.rows.map(normalizePerson), count, hasMore: from + PEOPLE_PAGE < count, areas: Array.isArray(answer.areas) ? answer.areas : [], noArea: Number(answer.no_area ?? 0) }
}

export async function fetchHouseholdPage(page: number, queryTerm: string, forceFresh = false): Promise<HouseholdPage> {
  if (!supabase) return { rows: [], count: null, hasMore: false }
  const key = cacheKey(queryTerm, page)
  const cached = householdCache.get(key)
  if (!forceFresh && cached && Date.now() - cached.savedAt < CACHE_TTL) return cached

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

const FIRST_HOUSEHOLDS = cacheKey('', 0)

function keepHouseholds(key: string, value: HouseholdPage) {
  householdCache.set(key, { ...value, savedAt: Date.now() })
  rememberPeople(value.rows.map((row) => ({ id: row.husband_person_id, name: row.husband_name, gender: 'male' })))
  if (key === FIRST_HOUSEHOLDS) save('households-50', value)
}

/** First page from the list already on this device, whatever its age. */
export const knownPeople = (term: string, filters: DirectoryFilters): PeoplePage | null => haveIndex() ? localPage(0, term, filters) : null

export function knownHouseholds(term: string): HouseholdPage | null {
  const key = cacheKey(term, 0)
  return householdCache.get(key) ?? (key === FIRST_HOUSEHOLDS ? readSaved<HouseholdPage>('households-50') : null)
}

