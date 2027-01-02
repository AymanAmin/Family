/**
 * Who is who, worked out from the recorded ties alone: the same rules as `get_person_kinship` and `get_person_extended_kinship`
 * in the database (checked against them for everyone in the record). Change them together.
 */
export type Tie = { source: string; target: string; type: string; notes: string | null }
export type Kin = { related_person_id: string; full_name: string; gender: string | null; relation_type: string; relation_detail: string | null; is_inferred: boolean; shared_parent_count: number | null }
type Person = { full_name: string; gender: string | null }
export type KinGraph = { person: (id: string) => Person | undefined; parents: Map<string, Set<string>>; children: Map<string, Set<string>>; ties: Map<string, Tie[]> }

const NONE = new Set<string>()
const add = <T,>(map: Map<string, Set<T>>, key: string, value: T) => { const set = map.get(key); if (set) set.add(value); else map.set(key, new Set([value])) }

export function buildGraph(list: Tie[], person: KinGraph['person']): KinGraph {
  const graph: KinGraph = { person, parents: new Map(), children: new Map(), ties: new Map() }
  for (const tie of list) {
    if (tie.type === 'parent' || tie.type === 'child') {
      const [parent, child] = tie.type === 'parent' ? [tie.source, tie.target] : [tie.target, tie.source]
      add(graph.parents, child, parent)
      add(graph.children, parent, child)
    } else for (const id of new Set([tie.source, tie.target])) { const own = graph.ties.get(id); if (own) own.push(tie); else graph.ties.set(id, [tie]) }
  }
  return graph
}

/** One line for each person and relation; what was recorded goes before what was worked out. */
function collector(graph: KinGraph, me: string) {
  const found = new Map<string, Kin>()
  return {
    put(id: string, relation_type: string, relation_detail: string | null, is_inferred: boolean, shared_parent_count: number | null = null) {
      const person = id === me ? undefined : graph.person(id)
      if (!person) return
      const key = `${id} ${relation_type}`
      const old = found.get(key)
      if (old && (Number(old.is_inferred) < Number(is_inferred) || (old.is_inferred === is_inferred && (old.shared_parent_count ?? -1) >= (shared_parent_count ?? -1)))) return
      found.set(key, { related_person_id: id, full_name: person.full_name, gender: person.gender, relation_type, relation_detail, is_inferred, shared_parent_count })
    },
    rows: () => [...found.values()].sort((a, b) => a.related_person_id < b.related_person_id ? -1 : a.related_person_id > b.related_person_id ? 1 : a.relation_type < b.relation_type ? -1 : a.relation_type > b.relation_type ? 1 : 0),
  }
}

const sideOf = (gender: string | null) => gender === 'male' ? 'paternal' : gender === 'female' ? 'maternal' : null
function uncleType(parent: string | null, own: string | null) {
  const side = sideOf(parent)
  return !side ? 'parent_sibling' : own === 'male' ? `${side}_uncle` : own === 'female' ? `${side}_aunt` : `${side}_parent_sibling`
}
function cousinType(parent: string | null, uncle: string | null) {
  const side = sideOf(parent)
  return side && uncle === 'male' ? `${side}_uncle_child` : side && uncle === 'female' ? `${side}_aunt_child` : 'cousin'
}

function around(graph: KinGraph, me: string) {
  const up = (id: string) => graph.parents.get(id) ?? NONE
  const down = (id: string) => graph.children.get(id) ?? NONE
  const other = (tie: Tie, id: string) => tie.source === id ? tie.target : tie.source
  const siblingTies = (id: string) => (graph.ties.get(id) ?? []).filter((tie) => tie.type === 'sibling').map((tie) => other(tie, id))
  const parents = [...up(me)].filter((id) => graph.person(id))
  const shared = new Map<string, number>()
  for (const parent of parents) for (const child of down(parent)) if (child !== me) shared.set(child, (shared.get(child) ?? 0) + 1)
  return { up, down, other, siblingTies, parents, shared, siblings: new Set([...siblingTies(me), ...shared.keys()]) }
}

function beyond(graph: KinGraph, me: string, out: ReturnType<typeof collector>, recordedToo: boolean) {
  const { up, down, siblingTies, parents, siblings } = around(graph, me)
  for (const parent of parents) {
    const gender = graph.person(parent)!.gender
    const near = new Set<string>(recordedToo ? siblingTies(parent) : [])
    for (const elder of up(parent)) for (const child of down(elder)) if (child !== parent) near.add(child)
    near.delete(me)
    for (const id of near) {
      const uncle = graph.person(id)
      if (!uncle) continue
      const side = sideOf(gender)
      out.put(id, uncleType(gender, uncle.gender), recordedToo
        ? side === 'paternal' ? 'مستنتجة من صلة الأب بإخوته' : side === 'maternal' ? 'مستنتجة من صلة الأم بإخوتها' : 'مستنتجة من صلة أحد الوالدين بإخوته'
        : side === 'paternal' ? 'من جهة الأب' : side === 'maternal' ? 'من جهة الأم' : 'من جهة أحد الوالدين', true)
      for (const child of down(id)) out.put(child, cousinType(gender, uncle.gender), `عن طريق ${uncle.full_name}`, true)
    }
    for (const elder of up(parent)) for (const great of up(elder)) out.put(great, 'great_grandparent', 'من الجيل الأعلى في شجرة النسب', true)
  }
  for (const sibling of siblings) {
    const name = graph.person(sibling)?.full_name
    if (name) for (const child of down(sibling)) out.put(child, graph.person(child)?.gender === 'female' ? 'niece' : 'nephew', `من أبناء ${name}`, true)
  }
}

export function kinOf(graph: KinGraph, me: string): Kin[] {
  const out = collector(graph, me)
  const { up, down, other, parents, shared } = around(graph, me)
  for (const id of parents) out.put(id, 'parent', null, false)
  for (const id of down(me)) out.put(id, 'child', null, false)
  for (const tie of graph.ties.get(me) ?? []) if (['spouse', 'sibling', 'guardian', 'other'].includes(tie.type)) out.put(other(tie, me), tie.type, tie.notes, false)
  for (const [id, count] of shared) out.put(id, 'sibling', count >= 2 ? 'يشترك معك في الأب والأم' : 'يشترك معك في أحد الوالدين', true, count)
  for (const parent of parents) {
    const side = sideOf(graph.person(parent)!.gender)
    for (const elder of up(parent)) out.put(elder, 'grandparent', side === 'paternal' ? 'من جهة الأب' : side === 'maternal' ? 'من جهة الأم' : 'من جهة أحد الوالدين', true)
  }
  for (const child of down(me)) for (const id of down(child)) { out.put(id, 'grandchild', 'مستنتجة من علاقة الأبناء', true); for (const great of down(id)) out.put(great, 'great_grandchild', 'من الجيل الأدنى في شجرة النسب', true) }
  beyond(graph, me, out, false)
  return out.rows()
}

export function extendedKinOf(graph: KinGraph, me: string): Kin[] {
  const out = collector(graph, me)
  beyond(graph, me, out, true)
  return out.rows()
}
