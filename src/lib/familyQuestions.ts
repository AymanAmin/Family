import { shown } from './pending'
import { shortName } from './arabicText'
import { publishesDirectly } from './roles'
import { supabase } from './supabase'

export type Someone = { id: string; name: string; gender: 'male' | 'female' | null }
export type Slot = 'father' | 'mother' | 'son' | 'daughter' | 'brother' | 'sister'
export type Question =
  | { key: string; kind: 'parent'; slot: 'father' | 'mother'; about: Someone; relation: string; likely: Someone[] }
  | { key: string; kind: 'fact'; fact: 'alive' | 'born'; about: Someone; relation: string }
  | { key: string; kind: 'more'; group: 'children' | 'siblings'; about: Someone; have: Someone[]; fatherName: string | null }
/** Without an account the person is remembered on this device only, and answers wait here until sign-in. */
export type Me = { person: Someone; approved: boolean; isAdmin: boolean; publishes: boolean; guest: boolean }

const LINK_EVENT = 'sila:account-link'
export const announceLink = () => window.dispatchEvent(new Event(LINK_EVENT))
export const onLinkChange = (listener: () => void) => { window.addEventListener(LINK_EVENT, listener); return () => window.removeEventListener(LINK_EVENT, listener) }

/** The person behind this account. A link still under review is enough: every answer is reviewed anyway. */
export async function loadMe(): Promise<{ state: 'unknown' | 'known'; me: Me | null; userId: string | null }> {
  const { data: session } = await supabase!.auth.getSession()
  const userId = session.session?.user.id ?? null
  if (!userId) {
    const guest = readGuest()
    return guest ? { state: 'known', userId, me: { person: guest, approved: false, isAdmin: false, publishes: false, guest: true } } : { state: 'unknown', me: null, userId }
  }
  const [profile, request] = await Promise.all([
    supabase!.from('profiles').select('role,linked_person_id').eq('id', userId).maybeSingle(),
    supabase!.from('account_link_requests').select('person_id,status').eq('user_id', userId).eq('status', 'pending').order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ])
  if (profile.error) throw profile.error
  const personId = profile.data?.linked_person_id ?? request.data?.person_id
  if (!personId) return { state: 'unknown', me: null, userId }
  const person = await supabase!.from('people').select('id,full_name,gender').eq('id', personId).or(shown()).maybeSingle()
  if (person.error) throw person.error
  if (!person.data) return { state: 'unknown', me: null, userId }
  return {
    state: 'known', userId,
    me: { person: { id: person.data.id, name: person.data.full_name, gender: person.data.gender }, approved: Boolean(profile.data?.linked_person_id), isAdmin: ['admin', 'super_admin'].includes(profile.data?.role ?? ''), publishes: publishesDirectly(profile.data?.role), guest: false },
  }
}

type Kin = { related_person_id: string; full_name: string; gender: Someone['gender']; relation_type: string }
const nearest = ['parent', 'grandparent', 'spouse', 'child', 'sibling', 'paternal_uncle', 'paternal_aunt', 'maternal_uncle', 'maternal_aunt']
// Said after "والد" or "والدة", so in the genitive.
const wording: Record<string, [male: string, female: string]> = {
  parent: ['والدك', 'والدتك'], grandparent: ['جدك', 'جدتك'], spouse: ['زوجك', 'زوجتك'], child: ['ابنك', 'ابنتك'], sibling: ['أخيك', 'أختك'],
  paternal_uncle: ['عمك', 'عمك'], paternal_aunt: ['عمتك', 'عمتك'], maternal_uncle: ['خالك', 'خالك'], maternal_aunt: ['خالتك', 'خالتك'],
}
const genderOf = (value: unknown): Someone['gender'] => {
  const row = (Array.isArray(value) ? value[0] : value) as { gender?: Someone['gender'] } | null
  return row?.gender ?? null
}

/** What the register does not know yet about this person's close family, nearest relatives first. */
export async function loadQuestions(me: Someone): Promise<Question[]> {
  const kinship = await supabase!.rpc('get_person_kinship', { p_person_id: me.id })
  if (kinship.error) throw kinship.error
  const kin = (kinship.data ?? []) as Kin[]
  const seen = new Set([me.id])
  const relatives: { person: Someone; relation: string }[] = []
  for (const type of nearest) for (const row of kin) {
    if (row.relation_type !== type || seen.has(row.related_person_id) || relatives.length >= 45) continue
    seen.add(row.related_person_id)
    relatives.push({ person: { id: row.related_person_id, name: row.full_name, gender: row.gender }, relation: wording[type][row.gender === 'female' ? 1 : 0] })
  }

  const ids = [me.id, ...relatives.map((item) => item.person.id)].join(',')
  // Parents are stored in either direction. Rows of my own still under review count as answered.
  const links = await supabase!.from('person_relationships')
    .select('source_person_id,target_person_id,relation_type,source:people!person_relationships_source_person_id_fkey(gender),target:people!person_relationships_target_person_id_fkey(gender)')
    .in('relation_type', ['parent', 'child']).in('status', ['approved', 'pending'])
    .or(`source_person_id.in.(${ids}),target_person_id.in.(${ids})`)
  if (links.error) throw links.error
  const parents = new Map<string, Someone['gender'][]>()
  for (const row of links.data ?? []) {
    const sourceIsParent = row.relation_type === 'parent'
    const child = sourceIsParent ? row.target_person_id : row.source_person_id
    parents.set(child, [...(parents.get(child) ?? []), genderOf(sourceIsParent ? row.source : row.target)])
  }
  const lacks = (id: string, gender: 'male' | 'female') => {
    const known = parents.get(id) ?? []
    return !known.includes(gender) && known.length < 2
  }

  const pick = (type: string): Someone[] => [...new Map(kin.filter((row) => row.relation_type === type).map((row) => [row.related_person_id, { id: row.related_person_id, name: row.full_name, gender: row.gender }])).values()]
  const childIds = new Set(pick('child').map((person) => person.id))
  const siblingIds = new Set(pick('sibling').map((person) => person.id))

  const questions: Question[] = []
  const ask = (person: Someone, relation: string) => {
    // My children's other parent is likely my spouse; my siblings' parents are likely mine.
    const likely = childIds.has(person.id) ? pick('spouse') : siblingIds.has(person.id) ? pick('parent') : []
    if (lacks(person.id, 'male')) questions.push({ key: `${person.id}:father`, kind: 'parent', slot: 'father', about: person, relation, likely: likely.filter((item) => item.gender === 'male') })
    if (lacks(person.id, 'female')) questions.push({ key: `${person.id}:mother`, kind: 'parent', slot: 'mother', about: person, relation, likely: likely.filter((item) => item.gender === 'female') })
  }
  const husband = me.gender === 'female' ? pick('spouse') : []
  const father = pick('parent').find((person) => person.gender === 'male')

  ask(me, '')
  questions.push({ key: `${me.id}:children`, kind: 'more', group: 'children', about: me, have: pick('child'), fatherName: me.gender === 'male' ? me.name : husband.length === 1 ? husband[0].name : null })
  questions.push({ key: `${me.id}:siblings`, kind: 'more', group: 'siblings', about: me, have: pick('sibling'), fatherName: father?.name ?? null })
  relatives.forEach((item) => ask(item.person, item.relation))

  // Facts, about parents and grandparents only: the person asked is likely to know, and nobody is asked about a living child.
  const elders = relatives.filter((item) => kin.some((row) => row.related_person_id === item.person.id && (row.relation_type === 'parent' || row.relation_type === 'grandparent')))
  const facts = await supabase!.from('people').select('id,is_deceased,birth_year').in('id', [me.id, ...elders.map((item) => item.person.id)])
  if (!facts.error) {
    const known = new Map((facts.data as { id: string; is_deceased: boolean; birth_year: number | null }[]).map((row) => [row.id, row]))
    elders.forEach(({ person, relation }) => { if (known.get(person.id)?.is_deceased === false) questions.push({ key: `${person.id}:alive`, kind: 'fact', fact: 'alive', about: person, relation }) })
    ;[{ person: me, relation: '' }, ...elders].forEach(({ person, relation }) => { if (known.has(person.id) && known.get(person.id)!.birth_year === null) questions.push({ key: `${person.id}:born`, kind: 'fact', fact: 'born', about: person, relation }) })
  }
  return questions
}

/** "راشد حمد سالم" → "حمد سالم": in names written this way the rest is the father's own name. */
export function fatherNameFrom(fullName: string): string {
  const words = fullName.trim().split(/\s+/)
  const first = shortName(fullName).split(' ').length > 2 ? 2 : 1
  const rest = words.slice(first)
  return rest.length >= 2 ? rest.join(' ') : ''
}

export async function findPeople(term: string, gender: 'male' | 'female', excludeId: string): Promise<(Someone & { birthYear: number | null })[]> {
  const { data, error } = await supabase!.rpc('search_people_names_v2', { p_query: term.trim(), p_limit: 6, p_exclude_id: excludeId, p_gender: gender, p_prefix: true })
  if (error) throw error
  return ((data ?? []) as { id: string; full_name: string; gender: Someone['gender']; birth_year: number | null }[]).map((row) => ({ id: row.id, name: row.full_name, gender: row.gender, birthYear: row.birth_year }))
}

export type Fact = { deceased: true } | { birthYear: number }
export async function sendFact(personId: string, fact: Fact) {
  const { error } = await supabase!.rpc('suggest_person_fact_v1', { p_person_id: personId, p_deceased: 'deceased' in fact, p_birth_year: 'birthYear' in fact ? fact.birthYear : null })
  if (error) throw error
}

export async function sendAnswer(anchorId: string, slot: Slot, answer: { id: string } | { name: string }) {
  const female = slot === 'mother' || slot === 'daughter' || slot === 'sister'
  const { error } = 'id' in answer
    ? await supabase!.rpc('link_person_in_context', { p_anchor_person_id: anchorId, p_existing_person_id: answer.id, p_relation_slot: slot })
    : await supabase!.rpc('create_person_in_context', { p_full_name: answer.name.trim(), p_gender: female ? 'female' : 'male', p_family_id: null, p_anchor_person_id: anchorId, p_relation_slot: slot })
  if (error) throw error
}

// ---- visitors without an account ----
const GUEST = 'sila:me'
const WAITING = 'sila:family-answers'
const SEND_AFTER = 'sila:send-after-login'
type Waiting = { anchorId: string; slot: Slot; answer: { id: string } | { name: string } } | { anchorId: string; fact: Fact }
const readJson = <T,>(key: string): T | null => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null } catch { return null } }
const writeJson = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value))

export const readGuest = () => readJson<Someone>(GUEST)
export function rememberGuest(person: Someone | null) {
  try { if (person) writeJson(GUEST, person); else localStorage.removeItem(GUEST) } catch { /* asked again next time */ }
  announceLink()
}
export const waitingAnswers = () => readJson<Waiting[]>(WAITING) ?? []
/** Throws when the device cannot keep it, so nobody is told an answer was saved when it was not. */
export function keepAnswer(answer: Waiting) { writeJson(WAITING, [...waitingAnswers(), answer].slice(-80)); announceLink() }
export function sendAfterLogin() { try { writeJson(SEND_AFTER, Date.now() + 2 * 3_600_000) } catch { /* the button on the page still sends */ } }
export const shouldSendNow = () => (readJson<number>(SEND_AFTER) ?? 0) > Date.now()

let lastSent = 0
/** How many answers were just sent on this page's behalf; asked once. */
export function takeSentCount() { const count = lastSent; lastSent = 0; return count }

/** After sign-in: ties the account to the person chosen on this device, then sends the waiting answers one by one. */
export async function sendWaiting(): Promise<{ sent: number; left: number }> {
  localStorage.removeItem(SEND_AFTER)
  const who = await loadMe()
  if (!who.userId) return { sent: 0, left: waitingAnswers().length }
  const guest = readGuest()
  if (who.state === 'unknown' && guest) {
    const { error } = await supabase!.from('account_link_requests').insert({ user_id: who.userId, person_id: guest.id, status: 'pending' })
    if (error) console.error('link request failed', error)
  }
  let sent = 0
  for (const item of waitingAnswers()) {
    try { await ('fact' in item ? sendFact(item.anchorId, item.fact) : sendAnswer(item.anchorId, item.slot, item.answer)) } catch (error) { console.error('answer not sent', error); continue }
    sent += 1
    // Saved after each one: closing the app half way never sends the same answer twice.
    writeJson(WAITING, waitingAnswers().filter((other) => JSON.stringify(other) !== JSON.stringify(item)))
  }
  lastSent = sent
  announceLink()
  return { sent, left: waitingAnswers().length }
}

// Questions already answered or set aside on this device. "لا أعرف" comes back after a month.
const STORE = 'sila:family-questions'
type Kept = Record<string, number>
const readKept = (): Kept => { try { return JSON.parse(localStorage.getItem(STORE) ?? '{}') as Kept } catch { return {} } }
export const isSettled = (key: string) => (readKept()[key] ?? 0) > Date.now()
export function settle(key: string, days: number) {
  try { localStorage.setItem(STORE, JSON.stringify({ ...readKept(), [key]: Date.now() + days * 86_400_000 })) } catch { /* asks again next time */ }
}
