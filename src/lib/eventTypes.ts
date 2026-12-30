const labels: Record<string, string> = {
  death: 'وفاة وعزاء', wedding: 'زواج', birth: 'مولود', naming: 'سماية', graduation: 'تخرج ونجاح', general: 'مناسبة عائلية', other: 'مناسبة', community: 'خبر عام', memory: 'ذكرى',
}

export const eventGlyphLabel = (type: string) => labels[type] ?? 'مناسبة'

export const eventFilters: Array<{ id: string; label: string; types: string[] }> = [
  { id: 'all', label: 'الكل', types: [] },
  { id: 'wedding', label: 'زواج', types: ['wedding'] },
  { id: 'birth', label: 'مواليد', types: ['birth', 'naming'] },
  { id: 'graduation', label: 'نجاح', types: ['graduation'] },
  { id: 'death', label: 'عزاء', types: ['death'] },
  { id: 'general', label: 'مناسبات أخرى', types: ['general', 'other'] },
]

/** A short blessing shown on the card, skipped when the author already wrote one. */
export function eventBlessing(type: string, description: string | null, gender?: string | null): string {
  const text = description ?? ''
  if (type === 'death') return text.includes('إليه راجعون') || text.includes('اليه راجعون') ? '' : 'إنا لله وإنا إليه راجعون'
  if (type === 'wedding') return text.includes('بارك الله') ? '' : 'بارك الله لهما وجمع بينهما في خير'
  if (type === 'birth' || type === 'naming') return text.includes('مواليد السعادة') ? '' : `${gender === 'female' ? 'جعلها' : 'جعله'} الله من مواليد السعادة`
  if (type === 'graduation') return text.includes('مبروك') ? '' : 'ألف مبروك، ومنها للأعلى'
  return ''
}
