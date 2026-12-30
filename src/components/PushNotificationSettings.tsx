import { createPortal } from 'react-dom'
import NoticeList, { useNotices } from './Notices'
import { useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { openAdminModeration, type PendingModerationCounts } from './AdminPendingDashboard'

const EMPTY_COUNTS: PendingModerationCounts = {
  primary_count: 0,
  edit_count: 0,
  membership_count: 0,
  relationship_change_count: 0,
  secondary_count: 0,
  total_count: 0,
}

const MODERATOR_ROLES = new Set(['family_moderator', 'content_moderator', 'admin', 'super_admin'])
const ADMIN_ROLES = new Set(['admin', 'super_admin'])

type NavigatorWithStandalone = Navigator & { standalone?: boolean }

function normalizeCounts(value: unknown): PendingModerationCounts {
  const raw = Array.isArray(value) ? value[0] : value
  const row = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    primary_count: Number(row.primary_count || 0),
    edit_count: Number(row.edit_count || 0),
    membership_count: Number(row.membership_count || 0),
    relationship_change_count: Number(row.relationship_change_count || 0),
    secondary_count: Number(row.secondary_count || 0),
    total_count: Number(row.total_count || 0),
  }
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  return Uint8Array.from([...rawData].map((character) => character.charCodeAt(0)))
}

function deviceLabel() {
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iPhone / iPad'
  if (/Android/i.test(ua)) return 'Android'
  if (/Windows/i.test(ua)) return 'Windows'
  if (/Macintosh/i.test(ua)) return 'Mac'
  return 'جهاز ويب'
}

function isIosDevice() {
  const ua = navigator.userAgent
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

function isStandaloneMode() {
  return window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as NavigatorWithStandalone).standalone)
}

export default function PushNotificationSettings() {
  const [session, setSession] = useState<Session | null>(null)
  const [subscription, setSubscription] = useState<PushSubscription | null>(null)
  const [permission, setPermission] = useState<NotificationPermission>(() => typeof Notification === 'undefined' ? 'denied' : Notification.permission)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [open, setOpen] = useState(false)
  const [role, setRole] = useState('')
  const [pendingCounts, setPendingCounts] = useState<PendingModerationCounts>(EMPTY_COUNTS)
  const [dismissed, setDismissed] = useState(() => localStorage.getItem('family-push-prompt-dismissed') === '1')

  const browserSupportsPush = useMemo(() => (
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  ), [])
  const iosNeedsHomeScreenInstall = useMemo(() => isIosDevice() && !isStandaloneMode(), [])
  const supported = browserSupportsPush && !iosNeedsHomeScreenInstall
  const canModerate = MODERATOR_ROLES.has(role)
  const canSendTest = ADMIN_ROLES.has(role)

  async function persistSubscription(current: PushSubscription, userId: string) {
    if (!supabase) throw new Error('تعذر الاتصال بخدمة الإشعارات.')
    const json = current.toJSON()
    const keys = json.keys
    if (!keys?.p256dh || !keys.auth) throw new Error('تعذر قراءة مفاتيح اشتراك الجهاز.')

    const { error } = await supabase.from('push_subscriptions').upsert({
      user_id: userId,
      endpoint: current.endpoint,
      p256dh: keys.p256dh,
      auth_key: keys.auth,
      user_agent: navigator.userAgent,
      device_label: deviceLabel(),
      is_active: true,
      last_seen_at: new Date().toISOString(),
    }, { onConflict: 'endpoint' })
    if (error) throw error
  }

  useEffect(() => {
    if (!supabase) return

    let mounted = true
    async function syncSession(nextSession: Session | null) {
      if (!mounted) return
      setSession(nextSession)
      if (!nextSession) {
        setRole('')
        setPendingCounts(EMPTY_COUNTS)
        return
      }
      const { data } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', nextSession.user.id)
        .maybeSingle()
      if (mounted) setRole(String(data?.role || ''))
    }

    void supabase.auth.getSession().then(({ data }) => syncSession(data.session))
    const { data: { subscription: authSubscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      void syncSession(nextSession)
    })
    return () => {
      mounted = false
      authSubscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!supported) return
    void navigator.serviceWorker.ready
      .then((registration) => registration.pushManager.getSubscription())
      .then((current) => setSubscription(current))
      .catch((): void => {})
  }, [supported])

  useEffect(() => {
    if (!supported || !session || !supabase || permission !== 'granted') return

    let cancelled = false
    const reconcile = async () => {
      try {
        const registration = await navigator.serviceWorker.ready
        const current = await registration.pushManager.getSubscription()
        if (cancelled) return
        setSubscription(current)
        if (!current) return
        await persistSubscription(current, session.user.id)
      } catch (error) {
        console.warn('Unable to refresh Web Push subscription.', error)
      }
    }

    const onVisible = (): void => {
      if (document.visibilityState === 'visible') void reconcile()
    }
    const onFocus = (): void => {
      void reconcile()
    }
    const onControllerChange = (): void => {
      void reconcile()
    }

    void reconcile()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onFocus)
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)

    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onFocus)
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
    }
  }, [permission, session, supported])

  useEffect(() => {
    const receiveCounts = (event: Event) => {
      const detail = (event as CustomEvent<PendingModerationCounts>).detail
      if (detail) setPendingCounts(detail)
    }
    window.addEventListener('sila:pending-counts-updated', receiveCounts)
    return () => window.removeEventListener('sila:pending-counts-updated', receiveCounts)
  }, [])

  useEffect(() => {
    if (!supabase || !session || !canModerate) {
      setPendingCounts(EMPTY_COUNTS)
      return
    }

    async function loadPendingCounts() {
      if (!supabase) return
      const { data, error } = await supabase.rpc('get_pending_moderation_counts')
      if (!error) setPendingCounts(normalizeCounts(data))
    }

    void loadPendingCounts()
    const interval = window.setInterval((): void => { void loadPendingCounts() }, 45_000)
    return () => window.clearInterval(interval)
  }, [canModerate, session])

  async function invoke(action: string, extra: Record<string, unknown> = {}) {
    if (!supabase) throw new Error('تعذر الاتصال بخدمة الإشعارات.')
    const { data, error } = await supabase.functions.invoke('push-notifications', { body: { action, ...extra } })
    if (error) throw error
    return data as Record<string, unknown>
  }

  async function enablePush() {
    if (!supported || !session || !supabase) return
    setBusy(true)
    setMessage('')
    try {
      const nextPermission = await Notification.requestPermission()
      setPermission(nextPermission)
      if (nextPermission !== 'granted') throw new Error('لم يتم السماح بالإشعارات من المتصفح.')

      const keyResponse = await invoke('public-key')
      const publicKey = String(keyResponse.publicKey || '')
      if (!publicKey) throw new Error('مفتاح الإشعارات غير مهيأ بعد في الخادم.')

      const registration = await navigator.serviceWorker.ready
      let current = await registration.pushManager.getSubscription()
      if (!current) {
        current = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        })
      }

      await persistSubscription(current, session.user.id)

      setSubscription(current)
      localStorage.removeItem('family-push-prompt-dismissed')
      setDismissed(false)
      setMessage('تم تفعيل الإشعارات، وستصلك حتى لو كان التطبيق مغلقًا.')
      setOpen(true)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'تعذر تفعيل الإشعارات.')
      setOpen(true)
    } finally {
      setBusy(false)
    }
  }

  async function disablePush() {
    if (!supabase || !session) return
    setBusy(true)
    setMessage('')
    try {
      const registration = await navigator.serviceWorker.ready
      const current = await registration.pushManager.getSubscription()
      if (current) {
        await supabase.from('push_subscriptions').delete().eq('endpoint', current.endpoint)
        await current.unsubscribe()
      }
      setSubscription(null)
      setMessage('تم إيقاف الإشعارات على هذا الجهاز.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'تعذر إيقاف الإشعارات.')
    } finally {
      setBusy(false)
    }
  }

  async function testPush() {
    setBusy(true)
    setMessage('')
    try {
      const result = await invoke('self-test')
      const sent = Number(result.sent || 0)
      setMessage(sent > 0 ? 'تم إرسال إشعار تجريبي إلى هذا الجهاز.' : 'لم نجد اشتراكًا نشطًا لإرسال الاختبار.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'تعذر إرسال الإشعار التجريبي.')
    } finally {
      setBusy(false)
    }
  }

  function dismissPrompt() {
    localStorage.setItem('family-push-prompt-dismissed', '1')
    setDismissed(true)
  }

  function goToPendingReviews() {
    const tab = pendingCounts.primary_count > 0 ? 'requests' : 'edits'
    setOpen(false)
    openAdminModeration(tab)
  }

  const [barHost, setBarHost] = useState<HTMLElement | null>(null)
  useEffect(() => setBarHost(document.querySelector<HTMLElement>('.account-area')), [])

  const notices = useNotices(session?.user.id)

  if (!session) return null

  const active = permission === 'granted' && Boolean(subscription)
  const showPrompt = supported && !active && permission === 'default' && !dismissed
  const pendingTotal = canModerate ? pendingCounts.total_count : 0
  const waiting = pendingTotal + notices.unread
  const pendingEdits = pendingCounts.edit_count + pendingCounts.relationship_change_count

  return (
    <>
      {showPrompt && (
        <aside className="push-permission-prompt" role="dialog" aria-label="تفعيل إشعارات صلة">
          <div className="push-prompt-icon">🔔</div>
          <div className="push-prompt-copy">
            <strong>لا تفوّت نتيجة طلبك</strong>
            <span>فعّل إشعارات صلة ليصلك الاعتماد أو الرفض حتى لو كان التطبيق مغلقًا.</span>
          </div>
          <div className="push-prompt-actions">
            <button type="button" className="push-enable" disabled={busy} onClick={() => void enablePush()}>{busy ? 'جارٍ التفعيل…' : 'تفعيل الإشعارات'}</button>
            <button type="button" className="push-later" onClick={dismissPrompt}>لاحقًا</button>
          </div>
        </aside>
      )}

      {barHost && createPortal(<button className={`push-floating-button ${active ? 'active' : ''} ${waiting > 0 ? 'has-pending' : ''}`} type="button" aria-label={waiting > 0 ? `الإشعارات، ${waiting} جديد` : 'الإشعارات'} onClick={() => setOpen((value) => !value)}>
        <span><svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9.5a6 6 0 0 1 12 0c0 5.5 2.2 7 2.2 7H3.8S6 15 6 9.5Z" /><path d="M10 20a2.2 2.2 0 0 0 4 0" /></svg></span>
        {waiting > 0 ? <b className="push-pending-badge">{waiting > 99 ? '99+' : waiting}</b> : <i aria-hidden="true" />}
      </button>, barHost)}

      {open && (
        <aside className="push-settings-sheet" role="dialog" aria-label="الإشعارات">
          <div className="push-sheet-head">
            <div><strong>الإشعارات</strong></div>
            <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق">×</button>
          </div>

          {canModerate && pendingTotal > 0 && (
            <div className="push-admin-review-card">
              <div className="push-admin-review-title"><span>!</span><div><strong>{pendingTotal} طلبًا يحتاج مراجعتك</strong><small>الأرقام تشمل كل ما يقع ضمن صلاحياتك.</small></div></div>
              <div className="push-admin-review-stats">
                <span><b>{pendingCounts.primary_count}</b><small>طلبات</small></span>
                <span><b>{pendingEdits}</b><small>تعديلات</small></span>
                <span><b>{pendingCounts.membership_count}</b><small>انتماءات</small></span>
              </div>
              <button type="button" className="push-review-now" onClick={goToPendingReviews}>التوجه لاعتماد الطلبات</button>
            </div>
          )}

          <NoticeList rows={notices.rows} unread={notices.unread} onOpen={() => setOpen(false)} />

          {supported && <><h3 className="notices-phone">إشعارات الجهاز</h3>
          <div className={`push-status-row ${active ? 'on' : 'off'}`}><span>{active ? '●' : '○'}</span><strong>{active ? 'الإشعارات تعمل' : 'الإشعارات متوقفة'}</strong></div>
          {message && <p className="push-message">{message}</p>}
          <div className="push-sheet-actions">
            {active ? <>
              {canSendTest && <button type="button" className="push-test" disabled={busy} onClick={() => void testPush()}>إرسال إشعار تجريبي</button>}
              <button type="button" className="push-disable" disabled={busy} onClick={() => void disablePush()}>إيقاف الإشعارات على هذا الجهاز</button>
            </> : permission !== 'denied' ? (
              <button type="button" className="push-enable full" disabled={busy} onClick={() => void enablePush()}>تفعيل الإشعارات</button>
            ) : <p className="push-browser-note">اسمح بالإشعارات من إعدادات المتصفح أو إعدادات التطبيق ثم افتح هذه الشاشة مجددًا.</p>}
          </div></>}
        </aside>
      )}
    </>
  )
}
