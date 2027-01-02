/** A family's elder is listed among the top ancestors once this many generations of his descendants are recorded. */
export const ELDER_GENERATIONS = 4
export const ELDER_RULE = `يُحسب الجد الأعلى من ${ELDER_GENERATIONS} أجيال مسجلة فما فوق.`
export const isElder = (ancestor: { max_depth: number }) => ancestor.max_depth >= ELDER_GENERATIONS
