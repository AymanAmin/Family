import { arabicCount } from './arabicText'
import { readSaved, save } from './savedData'
import { supabase } from './supabase'

export type Contributor = {
  person_id: string | null; full_name: string | null; gender: string | null; photo_url: string | null
  people_count: number; relationships_count: number; events_count: number; total_count: number
}
export type NamedContributor = Contributor & { person_id: string; full_name: string }

const KEY = 'contributors'
export const savedContributors = () => readSaved<Contributor[]>(KEY)

let pending: Promise<Contributor[]> | null = null
/** Home and the thank-you page share one request. */
export function loadContributors(): Promise<Contributor[]> {
  pending ??= (async () => {
    if (!supabase) throw new Error('offline')
    const { data, error } = await supabase.rpc('list_public_contributors_v1')
    if (error) throw error
    const rows = ((data ?? []) as Contributor[]).map((row) => ({
      ...row, people_count: Number(row.people_count), relationships_count: Number(row.relationships_count),
      events_count: Number(row.events_count), total_count: Number(row.total_count),
    }))
    save(KEY, rows)
    return rows
  })().finally(() => { pending = null })
  return pending
}

export const isNamed = (row: Contributor): row is NamedContributor => Boolean(row.person_id && row.full_name)
export const personsAdded = (count: number) => arabicCount(count, { one: 'شخصًا واحدًا', two: 'شخصين', few: 'أشخاص', many: 'شخصًا' })
const itemsAdded = (count: number) => arabicCount(count, { one: 'إضافة واحدة', two: 'إضافتين', few: 'إضافات', many: 'إضافة' })

/** "أضاف 675 شخصًا" / "أضافت 3 أشخاص". */
export function contributionLine(row: Contributor) {
  const verb = row.gender === 'female' ? 'أضافت' : 'أضاف'
  return row.people_count ? `${verb} ${personsAdded(row.people_count)}` : `${row.gender === 'female' ? 'قدّمت' : 'قدّم'} ${itemsAdded(row.total_count)}`
}

export const isThanksScreen = () => new URL(window.location.href).searchParams.get('screen') === 'thanks'

export function openThanks() {
  const url = new URL(window.location.href)
  url.searchParams.set('screen', 'thanks')
  const state = window.history.state && typeof window.history.state === 'object' ? window.history.state : {}
  const depth = typeof state.__familyDepth === 'number' ? state.__familyDepth : 0
  window.history.pushState({ ...state, __familyApp: true, __familyDepth: depth + 1, __familyScrollY: 0 }, '', url.toString())
  window.dispatchEvent(new Event('sila:thanks'))
}
