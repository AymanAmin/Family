/** Names a road between two people the way it is said at home: "ابن عم خالد", "أخو زوجة خالد". */
type Step = { gender: string | null; relation_type: string }

const female = (step: Step) => step.gender === 'female'
const child = (step: Step) => female(step) ? 'بنت' : 'ابن'

/** One stretch without a marriage. `road[0]` is the person it starts from. */
function stretch(road: Step[]): string[] {
  let top = 0
  while (road[top + 1]?.relation_type === 'parent') top += 1
  const sibling = road[top + 1]?.relation_type === 'sibling'
  const down = road.length - 1 - top
  const last = road[road.length - 1]
  if (down === 0) {
    if (top === 0) return []
    if (top === 1) return [female(last) ? 'أم' : 'أبو']
    return [female(last) ? 'جدة' : 'جد', ...stretch(road.slice(0, top - 1))]
  }
  // Straight down from where it starts.
  if (top === 0 && !sibling) return down === 2 ? [female(last) ? 'حفيدة' : 'حفيد'] : road.slice(1).reverse().map(child)
  // The brother or sister of someone on the way up.
  const branch = road[top + 1]
  const from = sibling ? top : top - 1
  const below = road.slice(top + 2).reverse().map(child)
  if (from === 0) return [...below, female(branch) ? 'أخت' : 'أخو']
  const side = female(road[from]) ? (female(branch) ? 'خالة' : 'خال') : (female(branch) ? 'عمة' : 'عم')
  return [...below, side, ...stretch(road.slice(0, from))]
}

/** The words in order, without the name they lead to. */
function words(path: Step[]): string[] {
  let all: string[] = []
  let start = 0
  for (let index = 1; index <= path.length; index += 1) {
    if (index < path.length && path[index].relation_type !== 'spouse') continue
    all = [...stretch(path.slice(start, index)), ...all]
    if (index < path.length) all = [female(path[index]) ? 'زوجة' : 'زوج', ...all]
    start = index
  }
  return all
}

const inside: Record<string, string> = { أبو: 'أبي', أخو: 'أخي' }
const known: Record<string, string> = { أبو: 'الأب', أخو: 'الأخ' }

/** "ابن عم خالد" */
export function kinshipOf(path: Step[], name: string) {
  return [...words(path).map((word, index) => index ? inside[word] ?? word : word), name].join(' ')
}
/** "ابن العم", for a list of choices. */
export function kinshipTitle(path: Step[]) {
  const all = words(path)
  return all.map((word, index) => index === all.length - 1 ? known[word] ?? `ال${word}` : index ? inside[word] ?? word : word).join(' ')
}
