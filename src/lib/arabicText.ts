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

/** The kinship result as people say it: "منيرة سالم عمة راشد حمد". */
export function kinshipSentence(fromName: string, toName: string, label: string) {
  const from = shortName(fromName)
  const to = shortName(toName)
  const sentence = relationSentence(label, from)
  return sentence ? `${to} ${sentence}` : `${to} بالنسبة إلى ${from}: ${label}`
}

/**
 * Turns an engine label ("ابن العم") into the everyday possessive ("ابن عم خالد").
 * Returns null for labels that cannot be joined to a name safely.
 */
export function relationSentence(label: string, ofName: string): string | null {
  const clean = label.trim()
  if (!clean || /[/·\d]/u.test(clean) || clean.includes('الجيل') || clean.includes('غير')) return null
  const single: Record<string, string> = {
    أب: 'والد', أم: 'والدة', الأب: 'والد', الأم: 'والدة', أخ: 'أخو', الأخ: 'أخو', بنت: 'ابنة',
  }
  if (single[clean]) return `${single[clean]} ${ofName}`
  const words = clean.split(/\s+/)
  if (words.length > 3) return null
  const last = words.pop() ?? ''
  const bare = last.replace(/^ال/u, '')
  const inCompound: Record<string, string> = { أب: 'والد', أم: 'والدة', أخ: 'أخي' }
  return [...words, words.length ? inCompound[bare] ?? bare : bare, ofName].join(' ')
}
