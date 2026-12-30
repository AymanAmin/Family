import { supabase } from './supabase'
import { visitorKey } from './visit'

export type ReportKind = 'event' | 'person' | 'comment' | 'general'
export type ReportTarget = { kind: ReportKind; id: string | null; title: string }
export const REPORT_REASONS = { wrong: 'معلومة غير صحيحة', private: 'معلومة أو صورة خاصة', remove: 'يخصني وأريد إزالته', offensive: 'كلام مسيء', question: 'سؤال', other: 'سبب آخر' } as const
export type ReportReason = keyof typeof REPORT_REASONS

const OPEN = 'sila:report'
export const openReport = (target: ReportTarget) => window.dispatchEvent(new CustomEvent<ReportTarget>(OPEN, { detail: target }))
export function onReport(listener: (target: ReportTarget) => void) {
  const hear = (event: Event) => listener((event as CustomEvent<ReportTarget>).detail)
  window.addEventListener(OPEN, hear)
  return () => window.removeEventListener(OPEN, hear)
}

export async function sendReport(target: ReportTarget, reason: ReportReason, note: string, contact: string) {
  const { error } = await supabase!.rpc('submit_content_report_v1', { p_kind: target.kind, p_record_id: target.id, p_reason: reason, p_note: note || null, p_contact: contact || null, p_visitor_key: visitorKey() })
  if (error) throw error
}
