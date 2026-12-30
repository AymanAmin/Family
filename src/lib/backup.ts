import { supabase } from './supabase'

export type BackupRow = Record<string, unknown>
export type BackupSnapshot = {
  backup_version: number
  generated_at: string
  project_ref: string
  scope: string
  table_order: string[]
  row_counts: Record<string, number>
  total_rows: number
  tables: Record<string, BackupRow[]>
}

const LAST_KEY = 'family:last-full-backup-at'
export const BACKUP_EVENT = 'sila:backup-taken'

export function safeDateForFile(value: string) {
  return value.replace(/[:.]/g, '-').replace('T', '_').replace('Z', '')
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function readLastBackup(): string | null {
  try { return localStorage.getItem(LAST_KEY) } catch { return null }
}

export function rememberBackup(when: string) {
  try { localStorage.setItem(LAST_KEY, when) } catch { /* storage can be disabled */ }
  window.dispatchEvent(new Event(BACKUP_EVENT))
}

/** One-tap backup in JSON, the only format the platform can restore from. */
export async function downloadJsonBackup(): Promise<BackupSnapshot> {
  if (!supabase) throw new Error('offline')
  const { data, error } = await supabase.functions.invoke('admin-backup', { body: {} })
  if (error || !data || data.error || !data.generated_at) throw new Error(String(data?.error || error?.message || 'backup failed'))
  const snapshot = data as BackupSnapshot
  downloadBlob(new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json;charset=utf-8' }), `family-full-backup_${safeDateForFile(snapshot.generated_at)}.json`)
  rememberBackup(snapshot.generated_at)
  return snapshot
}
