import { useEffect, useState } from 'react'
import { arabicCount } from '../lib/arabicText'
import { BACKUP_EVENT, downloadJsonBackup, readLastBackup } from '../lib/backup'

const LATER_KEY = 'sila:backup-later-until'
const DAY = 86_400_000

const ageInDays = () => {
  const last = readLastBackup()
  return last ? Math.floor((Date.now() - new Date(last).getTime()) / DAY) : null
}
const postponed = () => { try { return Number(localStorage.getItem(LATER_KEY) ?? 0) > Date.now() } catch { return false } }

/** For the primary administrator: shown when this device has no backup from the last seven days. */
export default function BackupReminder() {
  const [age, setAge] = useState(ageInDays)
  const [hidden, setHidden] = useState(postponed)
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle')

  useEffect(() => {
    const refresh = () => setAge(ageInDays())
    window.addEventListener(BACKUP_EVENT, refresh)
    return () => window.removeEventListener(BACKUP_EVENT, refresh)
  }, [])

  async function take() {
    setState('busy')
    try { await downloadJsonBackup(); setState('done') } catch (error) { console.error('backup failed', error); setState('failed') }
  }

  function later() {
    try { localStorage.setItem(LATER_KEY, String(Date.now() + DAY)) } catch { /* asks again next time */ }
    setHidden(true)
  }

  if (state === 'done') return <aside className="backup-reminder is-done" role="status"><strong>نزّلنا نسخة كاملة من السجل</strong><p>ستجدها في ملفات جهازك. فيها بيانات خاصة، فاحفظها في مكان آمن ولا ترسلها لأحد.</p></aside>
  if (hidden || (age !== null && age < 7)) return null

  return <aside className="backup-reminder" aria-label="تذكير النسخة الاحتياطية">
    <strong>{age === null ? 'خذ نسخة احتياطية من السجل' : `آخر نسخة احتياطية قبل ${arabicCount(age, { one: 'يوم', two: 'يومين', few: 'أيام', many: 'يومًا' })}`}</strong>
    <p>{state === 'failed' ? 'تعذر تنزيل النسخة. تأكد من الاتصال وحاول مرة أخرى.' : age === null ? 'لم تُؤخذ نسخة من هذا الجهاز بعد. تحفظ لك الأسماء والصلات والأخبار إن ضاع شيء.' : 'نسخة كل أسبوع تحفظ لك الأسماء والصلات والأخبار إن ضاع شيء.'}</p>
    <div><button className="primary" type="button" disabled={state === 'busy'} onClick={() => void take()}>{state === 'busy' ? 'جارٍ التجهيز…' : 'نزّل نسخة الآن'}</button><button type="button" disabled={state === 'busy'} onClick={later}>ذكّرني غدًا</button></div>
  </aside>
}
