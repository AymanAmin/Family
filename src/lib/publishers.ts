import { loadPublisher } from './comments'
import { readSaved, save } from './savedData'
import { supabase } from './supabase'

/**
 * Which accounts a person publishes from. An account is private, but who published an approved story is shown on that story, so one
 * story of each account answers it; the answer is kept for a day.
 */
const STORE = 'publishers'
const KEEP_MS = 24 * 60 * 60_000
type Known = Record<string, { person: string | null; at: number }>

export async function accountsOf(personId: string): Promise<string[]> {
  const { data, error } = await supabase!.from('events').select('id,created_by').eq('status', 'approved').order('created_at', { ascending: false }).limit(1000)
  if (error) throw error
  const sample = new Map<string, string>()
  for (const row of data ?? []) if (row.created_by && !sample.has(row.created_by)) sample.set(row.created_by, row.id)
  const known = readSaved<Known>(STORE) ?? {}
  const ask = [...sample].filter(([account]) => !known[account] || Date.now() - known[account].at > KEEP_MS)
  for (let index = 0; index < ask.length; index += 4) await Promise.all(ask.slice(index, index + 4).map(async ([account, story]) => {
    const publisher = await loadPublisher(story)
    if (publisher) known[account] = { person: publisher.person_id, at: Date.now() }
  }))
  if (ask.length) save(STORE, known)
  return [...sample.keys()].filter((account) => known[account]?.person === personId)
}
