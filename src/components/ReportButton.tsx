import { openReport, type ReportKind } from '../lib/reports'

export default function ReportButton({ kind, id, title }: { kind: ReportKind; id: string; title: string }) {
  return <button className="report-link" type="button" onClick={() => openReport({ kind, id, title })}>أبلغ عن خطأ أو مشكلة</button>
}
