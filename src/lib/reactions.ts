import { supabase } from './supabase'
import { visitorKey } from './visit'

const MINE = 'sila:reactions'
const readMine = (): string[] => { try { return JSON.parse(localStorage.getItem(MINE) ?? '[]') as string[] } catch { return [] } }
export const reacted = (id: string) => readMine().includes(id)

// Every story on screen asks at once; one request answers them all.
let waiting = new Map<string, ((count: number) => void)[]>()
let timer = 0
async function ask() {
  timer = 0
  const batch = waiting
  waiting = new Map()
  const { data, error } = await supabase!.rpc('list_event_reactions_v1', { p_event_ids: [...batch.keys()] })
  if (error) return
  const counts = new Map(((data ?? []) as { event_id: string; reactions: number }[]).map((row) => [row.event_id, Number(row.reactions)]))
  batch.forEach((listeners, id) => listeners.forEach((listener) => listener(counts.get(id) ?? 0)))
}
export function countFor(id: string, listener: (count: number) => void) {
  if (!supabase) return
  waiting.set(id, [...(waiting.get(id) ?? []), listener])
  if (!timer) timer = window.setTimeout((): void => { void ask() }, 60)
}

export async function react(id: string, on: boolean): Promise<number> {
  const { data, error } = await supabase!.rpc('react_to_event_v1', { p_event_id: id, p_visitor_key: visitorKey(), p_on: on })
  if (error) throw error
  try { localStorage.setItem(MINE, JSON.stringify([...readMine().filter((item) => item !== id), ...(on ? [id] : [])].slice(-300))) } catch { /* the count is still right */ }
  return Number(data)
}
