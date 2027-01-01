type CountForms = { one: string; two: string; few: string; many: string }

/** Arabic counted nouns: 1 ابن واحد، 2 ابنان، 3-10 أبناء، 11+ ابنًا (100 ابن). */
export function arabicCount(count: number, forms: CountForms): string {
  if (count === 1) return forms.one
  if (count === 2) return forms.two
  const lastTwo = count % 100
  if (lastTwo >= 3 && lastTwo <= 10) return `${count} ${forms.few}`
  if (lastTwo >= 11) return `${count} ${forms.many}`
  return `${count} ${forms.many.replace(/ًا$/u, '')}`
}

export const childrenCount = (count: number) => count === 0 ? 'لا أبناء مسجلون'
  : arabicCount(count, { one: 'ابن واحد', two: 'ابنان', few: 'أبناء', many: 'ابنًا' })
export const wivesCount = (count: number) => arabicCount(count, { one: 'زوجة واحدة', two: 'زوجتان', few: 'زوجات', many: 'زوجة' })
export const generationsCount = (count: number) => arabicCount(count, { one: 'جيل واحد', two: 'جيلان', few: 'أجيال', many: 'جيلًا' })
export const descendantsCount = (count: number) => arabicCount(count, { one: 'فرد من الذرية', two: 'فردان من الذرية', few: 'أفراد من الذرية', many: 'فردًا من الذرية' })
export const stepsCount = (count: number) => arabicCount(count, { one: 'خطوة واحدة', two: 'خطوتان', few: 'خطوات', many: 'خطوة' })

export const shortName = (fullName: string) => {
  const words = fullName.trim().split(/\s+/)
  // Keep compound first names such as "عبد الله" or "أبو القاسم" whole.
  const compound = ['عبد', 'أبو', 'ابو', 'أم', 'ام', 'سراج', 'نور', 'صلاح', 'علاء'].includes(words[0] ?? '') && /^ال/u.test(words[1] ?? '')
  return words.slice(0, compound ? 3 : 2).join(' ')
}

const joined = new Set(['عبد', 'أبو', 'ابو', 'أم', 'ام', 'ست', 'بنت', 'بت', 'حاج', 'الحاج'])
/** The person's own name apart from his fathers', so that a list of brothers can be read at a glance. */
export function splitName(fullName: string): [string, string] {
  const words = fullName.trim().split(/\s+/)
  const own = words.length > 2 && (joined.has(words[0]) || words[1] === 'الدين') ? 2 : 1
  return [words.slice(0, own).join(' '), words.slice(own).join(' ')]
}
