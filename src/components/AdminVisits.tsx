import { useEffect, useState } from 'react'
import { arabicCount } from '../lib/arabicText'
import { supabase } from '../lib/supabase'

type Group = { key: string; count: number }
type Day = { day: string; new: number; returning: number; visits: number }
type Visit = { last_at: string; is_new: boolean; is_member: boolean; visits: number; country: string | null; device: string; os: string; browser: string; source: string; installed: boolean; first_seen: string | null }
type Report = {
  days: number; since: string | null; visitors: number; visits: number; new: number; members: number; installed: number; yesterday: number
  daily: Day[]; groups: Partial<Record<'country' | 'device' | 'browser' | 'source', Group[]>>; recent: Visit[]
}

const PERIODS = [{ days: 1, label: 'اليوم' }, { days: 7, label: '7 أيام' }, { days: 30, label: '30 يومًا' }]
const devices: Record<string, string> = { android: 'هاتف أندرويد', ios: 'آيفون', tablet: 'جهاز لوحي', desktop: 'كمبيوتر', other: 'جهاز آخر' }
const browsers: Record<string, string> = { chrome: 'كروم', safari: 'سفاري', samsung: 'متصفح سامسونج', firefox: 'فايرفوكس', edge: 'إيدج', opera: 'أوبرا', inapp: 'داخل تطبيق آخر', other: 'متصفح آخر' }
const sources: Record<string, string> = { direct: 'مباشرة', play: 'تطبيق Google Play', share: 'رابط مشاركة', whatsapp: 'واتساب', facebook: 'فيسبوك', instagram: 'إنستغرام', x: 'إكس', telegram: 'تيليجرام', youtube: 'يوتيوب', tiktok: 'تيك توك', google: 'بحث جوجل', notification: 'إشعار', other: 'موقع آخر' }

const visitorsCount = (count: number) => count === 0 ? 'لا زوار' : arabicCount(count, { one: 'زائر واحد', two: 'زائران', few: 'زوار', many: 'زائرًا' })
const visitsCount = (count: number) => count === 0 ? 'لا زيارات' : arabicCount(count, { one: 'زيارة واحدة', two: 'زيارتان', few: 'زيارات', many: 'زيارة' })

let regions: Intl.DisplayNames | null = null
function countryName(code: string | null) {
  if (!code) return 'دولة غير معروفة'
  try { return (regions ??= new Intl.DisplayNames(['ar'], { type: 'region' })).of(code) ?? code } catch { return code }
}
const dayName = (day: string, style: 'short' | 'long') => new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', style === 'short' ? { day: 'numeric', month: 'numeric' } : { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${day}T12:00:00`))
const dateOf = (value: string) => new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long' }).format(new Date(value))
function ago(value: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000))
  if (minutes < 2) return 'الآن'
  if (minutes < 60) return `قبل ${arabicCount(minutes, { one: 'دقيقة', two: 'دقيقتين', few: 'دقائق', many: 'دقيقة' })}`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `قبل ${arabicCount(hours, { one: 'ساعة', two: 'ساعتين', few: 'ساعات', many: 'ساعة' })}`
  return dateOf(value)
}

function Breakdown({ title, note, rows, name }: { title: string; note?: string; rows: Group[] | undefined; name: (key: string) => string }) {
  const [all, setAll] = useState(false)
  if (!rows?.length) return null
  const total = rows.reduce((sum, row) => sum + row.count, 0)
  const shown = all ? rows : rows.slice(0, 5)
  return <section className="visits-group"><h3>{title}</h3>{note && <p>{note}</p>}
    <ul>{shown.map((row) => <li key={row.key}><span>{name(row.key)}</span><b>{row.count} <small>({Math.round(row.count / total * 100)}%)</small></b><i><u style={{ width: `${row.count / rows[0].count * 100}%` }} /></i></li>)}</ul>
    {rows.length > 5 && !all && <button type="button" onClick={() => setAll(true)}>عرض الكل ({rows.length})</button>}
  </section>
}

function DailyChart({ days }: { days: Day[] }) {
  const [picked, setPicked] = useState(days.length - 1)
  const top = Math.max(1, ...days.map((day) => day.new + day.returning))
  const day = days[Math.min(picked, days.length - 1)]
  const total = day.new + day.returning
  const step = days.length > 10 ? 7 : 1
  return <section className="visits-group"><h3>الزوار كل يوم</h3>
    <p className="visits-picked" aria-live="polite"><b>{dayName(day.day, 'long')}</b>: {visitorsCount(total)}{total > 0 && <>، منهم {day.new} جديد و{day.returning} عائد</>}</p>
    <div className={`visits-chart${days.length > 10 ? ' is-dense' : ''}`} role="group" aria-label="اختر يومًا لعرض عدد زواره">{days.map((item, i) => <button key={item.day} type="button" aria-pressed={i === picked} aria-label={`${dayName(item.day, 'long')}: ${visitorsCount(item.new + item.returning)}، ${item.new} جديد، ${item.returning} عائد`} onClick={() => setPicked(i)} onPointerEnter={(event) => { if (event.pointerType === 'mouse') setPicked(i) }}>
      <span className="visits-bar">{item.new > 0 && <i className="is-new" style={{ height: `${item.new / top * 100}%` }} />}{item.returning > 0 && <i className="is-back" style={{ height: `${item.returning / top * 100}%` }} />}</span>
      <small dir="ltr">{(days.length - 1 - i) % step === 0 ? dayName(item.day, 'short') : ''}</small>
    </button>)}</div>
  </section>
}

export default function AdminVisits({ active }: { active: boolean }) {
  const [days, setDays] = useState(1)
  const [report, setReport] = useState<Report | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading')
  const [round, setRound] = useState(0)

  useEffect(() => {
    if (!active || !supabase) return
    let current = true
    setState('loading')
    void supabase.rpc('get_visit_report_v1', { p_days: days }).then(({ data, error }) => {
      if (!current) return
      if (error) { setState(error.code === 'PGRST202' ? 'missing' : 'failed'); return }
      setReport(data as Report)
      setState('ready')
    })
    return () => { current = false }
  }, [active, days, round])

  if (!active) return null
  if (state === 'missing') return <div className="empty-state"><strong>إحصاءات الزوار لم تُفعّل بعد</strong><span>تحتاج إلى تحديث قاعدة البيانات أولًا.</span></div>

  const back = report ? report.visitors - report.new : 0
  return <section className={`visits-panel${state === 'loading' ? ' is-loading' : ''}`} aria-busy={state === 'loading'}>
    <div className="segmented-control" role="group" aria-label="الفترة">{PERIODS.map((period) => <button key={period.days} type="button" aria-pressed={days === period.days} className={days === period.days ? 'active' : ''} onClick={() => setDays(period.days)}>{period.label}</button>)}</div>
    {state === 'failed' ? <div className="empty-state"><strong>تعذر تحميل الإحصاءات</strong><button type="button" onClick={() => setRound(round + 1)}>حاول مرة أخرى</button></div>
      : !report ? <div className="contributor-ranking-skeleton" aria-label="جارٍ التحميل"><i /><i /><i /></div>
        : <>
          <div className="visits-total"><strong>{report.visitors}</strong><div><b>{report.days === 1 ? 'زوار اليوم' : `زوار آخر ${report.days} يومًا`.replace('7 يومًا', '7 أيام')}</b><span>{visitsCount(report.visits)}{report.days === 1 && report.since !== null && report.since < report.daily[0].day ? ` · أمس ${visitorsCount(report.yesterday)}` : ''}</span></div></div>
          {report.visitors > 0 && <>
            <div className="visits-split" aria-hidden="true">{report.new > 0 && <i className="is-new" style={{ flexGrow: report.new }} />}{back > 0 && <i className="is-back" style={{ flexGrow: back }} />}</div>
            <div className="visits-legend"><span className="is-new"><b>{report.new}</b> جديد، أول زيارة له</span><span className="is-back"><b>{back}</b> عائد، زارنا من قبل</span></div>
            <p className="visits-facts">{report.members} دخلوا بحساباتهم · {report.installed} فتحوه كتطبيق مثبّت</p>
            {report.daily.length > 1 && <DailyChart key={report.days} days={report.daily} />}
            <Breakdown title="من أي دولة؟" rows={report.groups.country} name={(key) => countryName(key || null)} />
            <Breakdown title="بأي جهاز؟" rows={report.groups.device} name={(key) => devices[key] ?? devices.other} />
            <Breakdown title="من أين وصلوا؟" note="«مباشرة» تعني كتابة العنوان أو فتح الموقع من أيقونته، أو رابطًا لم يُعرف مصدره." rows={report.groups.source} name={(key) => sources[key] ?? sources.other} />
            <Breakdown title="بأي متصفح؟" rows={report.groups.browser} name={(key) => browsers[key] ?? browsers.other} />
            <section className="visits-group"><h3>آخر الزيارات</h3><ul className="visits-recent">{report.recent.map((visit, i) => <li key={`${visit.last_at}-${i}`}>
              <span className={visit.is_new ? 'is-new' : 'is-back'}>{visit.is_new ? 'جديد' : 'عائد'}</span>
              <div><b>{countryName(visit.country)} · {visit.device === 'tablet' || visit.device === 'desktop' ? devices[visit.device] : devices[visit.os] ?? devices.other}</b>
                <small>{visit.source === 'direct' ? (visit.installed ? 'من التطبيق المثبّت' : 'مباشرة') : `من ${sources[visit.source] ?? sources.other}`}{visit.visits > 1 ? ` · ${visitsCount(visit.visits)} في اليوم` : ''}{!visit.is_new && visit.first_seen ? ` · أول زيارة ${dateOf(visit.first_seen)}` : ''}</small></div>
              <time dateTime={visit.last_at}>{ago(visit.last_at)}</time>
            </li>)}</ul></section>
          </>}
          {report.since && <p className="visits-facts">بدأ هذا الإحصاء المفصّل يوم {dayName(report.since, 'long')}. لا نحفظ عنوان الإنترنت ولا أسماء الزوار.</p>}
        </>}
  </section>
}
