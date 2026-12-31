import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import FamilyPicker from './FamilyPicker'
import AccountPersonLink, { useAccountLinks } from './AccountPersonLink'

type ManagedUser = {
  user_id: string
  email: string | null
  display_name: string | null
  role: string
  is_primary_admin: boolean
  created_at: string
  last_sign_in_at: string | null
}

type FamilyScope = {
  family_id: string
  family_name: string
  origin_place: string | null
}

type Props = {
  active: boolean
  currentUserId?: string | null
}

const PAGE_SIZE = 20

const roleLabels: Record<string, string> = {
  member: 'عضو',
  verified_member: 'عضو موثّق',
  family_moderator: 'مسؤول عائلة',
  trusted_contributor: 'مساهم مباشر',
  content_moderator: 'مشرف محتوى',
  admin: 'مدير',
  super_admin: 'مدير أعلى',
}

const roleDescriptions: Record<string, string> = {
  member: 'يرسل الإضافات والتعديلات للمراجعة قبل النشر.',
  verified_member: 'عضو مرتبط بسجل شخص معتمد؛ هذه الصفة تُمنح تلقائيًا.',
  family_moderator: 'يراجع فقط الطلبات التابعة للعائلات المحددة له، ولا يعتمد طلبه الشخصي.',
  trusted_contributor: 'تُنشر إضافاته مباشرة، ويعدّل ما أضافه وملفه فقط. لا يراجع ولا يعدّل ولا يحذف ما أضافه غيره.',
  content_moderator: 'يراجع المناسبات والمحتوى العام، ولا يعتمد طلبه الشخصي.',
  admin: 'يضيف مباشرة ويعتمد جميع الطلبات، لكنه لا يدير صلاحيات المدراء.',
  super_admin: 'الصلاحيات الحساسة وإدارة الأدوار والنطاقات.',
}

function formatDate(value: string | null) {
  if (!value) return 'لم يسجل الدخول بعد'
  return new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { dateStyle: 'medium' }).format(new Date(value))
}

function familyScopeCountLabel(count: number) {
  if (count === 1) return 'عائلة واحدة'
  if (count === 2) return 'عائلتان'
  if (count >= 3 && count <= 10) return `${count} عائلات`
  return `${count} عائلة`
}

export default function AdminUserRoles({ active, currentUserId }: Props) {
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState<ManagedUser[]>([])
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [message, setMessage] = useState('')
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null)
  const [pendingRole, setPendingRole] = useState<string | null>(null)
  const [busyUserId, setBusyUserId] = useState<string | null>(null)
  const [scopeFamilyId, setScopeFamilyId] = useState('')
  const [scopes, setScopes] = useState<FamilyScope[]>([])
  const [scopesLoading, setScopesLoading] = useState(false)
  const [confirmFamilyScopeFor, setConfirmFamilyScopeFor] = useState<string | null>(null)
  const timerRef = useRef<number | null>(null)
  const requestRef = useRef(0)

  const { links, reload: reloadLinks } = useAccountLinks(active ? rows.map((item) => item.user_id) : [])

  async function fetchPage(search: string, offset: number, append: boolean) {
    if (!active || !supabase) return
    const requestId = ++requestRef.current
    append ? setLoadingMore(true) : setLoading(true)
    setMessage('')

    const { data, error } = await supabase.rpc('list_registered_users_for_role_management', {
      p_search: search.trim() || null,
      p_limit: PAGE_SIZE + 1,
      p_offset: offset,
    })

    if (requestId !== requestRef.current) return
    setLoading(false)
    setLoadingMore(false)

    if (error) {
      setMessage(error.message.toLowerCase().includes('does not exist') ? 'شغّل أحدث migration لنظام الأدوار في Supabase.' : 'تعذر تحميل قائمة المستخدمين الآن.')
      return
    }

    const received = (data ?? []) as ManagedUser[]
    const page = received.slice(0, PAGE_SIZE)
    setHasMore(received.length > PAGE_SIZE)
    setRows((current) => append ? [...current, ...page] : page)
  }

  useEffect(() => {
    if (!active) return
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout((): void => {
      void fetchPage(query, 0, false)
    }, 280)
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [active, query])

  async function loadScopes(userId: string) {
    if (!supabase) return
    setScopesLoading(true)
    const { data, error } = await supabase.rpc('list_family_moderator_assignments', { p_user_id: userId })
    setScopesLoading(false)
    if (error) {
      if (!error.message.toLowerCase().includes('does not exist')) setMessage(error.message)
      setScopes([])
      return
    }
    setScopes((data ?? []) as FamilyScope[])
  }

  function openRolePanel(user: ManagedUser) {
    const next = expandedUserId === user.user_id ? null : user.user_id
    setExpandedUserId(next)
    setPendingRole(null)
    setScopeFamilyId('')
    setConfirmFamilyScopeFor(null)
    setScopes([])
    if (next) void loadScopes(user.user_id)
  }

  async function changeRole(user: ManagedUser, requestedRole: 'member' | 'trusted_contributor' | 'content_moderator' | 'admin') {
    if (!supabase || user.is_primary_admin) return
    setBusyUserId(user.user_id)
    setMessage('')
    const { data, error } = await supabase.rpc('set_platform_user_role', {
      p_user_id: user.user_id,
      p_role: requestedRole,
    })
    setBusyUserId(null)
    setPendingRole(null)

    if (error) {
      setMessage(error.message.toLowerCase().includes('does not exist') ? 'شغّل migration رقم 017 أولًا في Supabase.' : error.message)
      return
    }

    const actualRole = typeof data === 'string' && data ? data : requestedRole
    setRows((current) => current.map((item) => item.user_id === user.user_id ? { ...item, role: actualRole } : item))
    setScopes([])
    setScopeFamilyId('')
    setConfirmFamilyScopeFor(null)
    setMessage(`تم تحديث الصلاحية إلى «${roleLabels[actualRole] || actualRole}».`)
  }

  async function addFamilyScope(user: ManagedUser) {
    if (!supabase || !scopeFamilyId || user.is_primary_admin) return

    if (user.role === 'admin' || user.role === 'content_moderator' || user.role === 'trusted_contributor') {
      if (confirmFamilyScopeFor !== user.user_id) {
        setConfirmFamilyScopeFor(user.user_id)
        return
      }
    }

    setBusyUserId(user.user_id)
    setMessage('')
    const { data, error } = await supabase.rpc('set_family_moderator_assignment', {
      p_user_id: user.user_id,
      p_family_id: scopeFamilyId,
      p_enabled: true,
    })
    setBusyUserId(null)
    setConfirmFamilyScopeFor(null)

    if (error) {
      setMessage(error.message.toLowerCase().includes('does not exist') ? 'شغّل migration رقم 017 أولًا في Supabase.' : error.message)
      return
    }

    const actualRole = typeof data === 'string' && data ? data : 'family_moderator'
    setRows((current) => current.map((item) => item.user_id === user.user_id ? { ...item, role: actualRole } : item))
    setScopeFamilyId('')
    await loadScopes(user.user_id)
    setMessage('تم تغيير الدور إلى «مسؤول عائلة» وتعيين نطاق العائلة.')
  }

  async function removeFamilyScope(user: ManagedUser, familyId: string) {
    if (!supabase || user.is_primary_admin) return
    setBusyUserId(user.user_id)
    setMessage('')
    const { data, error } = await supabase.rpc('set_family_moderator_assignment', {
      p_user_id: user.user_id,
      p_family_id: familyId,
      p_enabled: false,
    })
    setBusyUserId(null)

    if (error) {
      setMessage(error.message)
      return
    }

    const actualRole = typeof data === 'string' && data ? data : 'member'
    setRows((current) => current.map((item) => item.user_id === user.user_id ? { ...item, role: actualRole } : item))
    await loadScopes(user.user_id)
    setMessage(actualRole === 'family_moderator'
      ? 'تمت إزالة نطاق العائلة.'
      : `تمت إزالة آخر عائلة، وعاد الدور تلقائيًا إلى «${roleLabels[actualRole] || actualRole}».`)
  }

  if (!active) return null

  return (
    <section className="admin-users-panel rbac-users-panel">
      <header className="admin-users-heading">
        <div>
          <span className="eyebrow">إدارة الصلاحيات</span>
          <h2>المستخدمون والأدوار</h2>
          <p>الدور يحدد ما يستطيع المستخدم فعله. «مسؤول عائلة» دور مستقل ومقيد بالعائلات المعيّنة له، ومشرف المحتوى مقيد بالمناسبات، والمدير لا يستطيع إدارة الأدوار.</p>
        </div>
        <span className="primary-admin-lock">◆ المدير الأعلى فقط</span>
      </header>

      <div className="admin-user-search">
        <span>⌕</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث بالاسم أو البريد الإلكتروني" autoComplete="off" />
        {query && <button type="button" onClick={() => setQuery('')} aria-label="مسح البحث">×</button>}
      </div>

      {message && <div className="admin-users-message">{message}</div>}

      {loading ? (
        <div className="admin-users-skeleton"><i /><i /><i /></div>
      ) : rows.length ? (
        <div className="admin-users-list">
          {rows.map((user) => {
            const isSelf = user.user_id === currentUserId
            const expanded = expandedUserId === user.user_id
            const role = user.role || 'member'
            return (
              <article className={`admin-user-card rbac-user-card role-${role}`} key={user.user_id}>
                <span className="admin-user-avatar">{(user.display_name || user.email || 'م').trim().charAt(0)}</span>
                <div className="admin-user-copy">
                  <div className="admin-user-name-line">
                    <strong>{user.display_name || 'مستخدم بدون اسم'}</strong>
                    <span className={`role-badge ${user.is_primary_admin ? 'primary' : role}`}>{user.is_primary_admin ? 'مدير أعلى' : roleLabels[role] || role}</span>
                    {role === 'family_moderator' && expanded && !scopesLoading && scopes.length > 0 && (
                      <span className="role-scope-count">{familyScopeCountLabel(scopes.length)}</span>
                    )}
                  </div>
                  <small dir="ltr">{user.email || '—'}</small>
                  <p>آخر دخول: {formatDate(user.last_sign_in_at)}{isSelf ? ' · حسابك' : ''}</p>
                </div>

                {!user.is_primary_admin && (
                  <div className="admin-user-actions">
                    <button type="button" className="manage-role" onClick={() => openRolePanel(user)}>{expanded ? 'إغلاق الصلاحيات' : 'إدارة الصلاحية'}</button>
                  </div>
                )}

                <AccountPersonLink link={links.get(user.user_id)} accountName={user.display_name || user.email || 'هذا المستخدم'} onChanged={async () => { await reloadLinks(); await fetchPage(query, 0, false) }} />

                {expanded && !user.is_primary_admin && (
                  <div className="rbac-role-panel">
                    <div className="rbac-current-role">
                      <span>الدور الحالي</span>
                      <strong>{roleLabels[role] || role}</strong>
                      <small>{roleDescriptions[role] || 'صلاحية مخصصة لهذا الحساب.'}</small>
                    </div>

                    <div className="rbac-role-options" aria-label="اختيار الدور">
                      {(['member', 'trusted_contributor', 'content_moderator', 'admin'] as const).map((nextRole) => (
                        <button
                          type="button"
                          key={nextRole}
                          className={pendingRole === nextRole ? 'selected' : role === nextRole || (nextRole === 'member' && role === 'verified_member') ? 'current' : ''}
                          onClick={() => setPendingRole(nextRole)}
                        >
                          <strong>{nextRole === 'member' ? 'عضو' : roleLabels[nextRole]}</strong>
                          <small>{nextRole === 'member' ? 'الموثق يبقى موثقًا تلقائيًا' : roleDescriptions[nextRole]}</small>
                        </button>
                      ))}
                    </div>

                    {pendingRole && (
                      <div className="rbac-confirm-strip">
                        <span>
                          تغيير الدور إلى «{pendingRole === 'member' ? 'عضو' : roleLabels[pendingRole]}»؟
                          {role === 'family_moderator' && scopes.length > 0 ? ' سيتم أيضًا إزالة جميع نطاقات العائلات الحالية.' : ''}
                        </span>
                        <button type="button" className="confirm" disabled={busyUserId === user.user_id} onClick={() => void changeRole(user, pendingRole as 'member' | 'trusted_contributor' | 'content_moderator' | 'admin')}>{busyUserId === user.user_id ? '…' : 'تأكيد'}</button>
                        <button type="button" onClick={() => setPendingRole(null)}>إلغاء</button>
                      </div>
                    )}

                    <div className="family-scope-manager">
                      <div className="family-scope-heading">
                        <div>
                          <strong>مسؤول عائلة</strong>
                          <small>هذا دور مستقل وليس صلاحية إضافية. يمكن تعيين أكثر من عائلة لنفس المسؤول، ولن يرى أو يعتمد خارج نطاقاته.</small>
                        </div>
                        {role === 'family_moderator' && <span>مفعّل{!scopesLoading && scopes.length ? ` · ${familyScopeCountLabel(scopes.length)}` : ''}</span>}
                      </div>

                      {scopesLoading ? <div className="picker-skeleton compact">جارٍ تحميل النطاقات…</div> : scopes.length ? (
                        <div className="family-scope-chips">
                          {scopes.map((scope) => (
                            <span key={scope.family_id}><b>{scope.family_name}</b><small>{scope.origin_place || 'عائلة معتمدة'}</small><button type="button" disabled={busyUserId === user.user_id} onClick={() => void removeFamilyScope(user, scope.family_id)} aria-label={`إزالة ${scope.family_name}`}>×</button></span>
                          ))}
                        </div>
                      ) : <p className="family-scope-empty">لم يتم تعيين عائلة لهذا المستخدم.</p>}

                      <div className="family-scope-add">
                        <FamilyPicker label="اختر عائلة لتعيينه مسؤولًا عنها" value={scopeFamilyId} onChange={(value) => { setScopeFamilyId(value); setConfirmFamilyScopeFor(null) }} required approvedOnly />

                        {(role === 'member' || role === 'verified_member') && scopeFamilyId && (
                          <div className="rbac-scope-warning">سيتم تغيير دور المستخدم من «{roleLabels[role]}» إلى «مسؤول عائلة» عند التأكيد.</div>
                        )}

                        {(role === 'admin' || role === 'content_moderator' || role === 'trusted_contributor') && scopeFamilyId && (
                          <div className="rbac-scope-warning danger">
                            تعيين هذه العائلة سيستبدل دور «{roleLabels[role]}» بدور «مسؤول عائلة»، وبالتالي سيفقد صلاحيات دوره الحالي.
                          </div>
                        )}

                        {confirmFamilyScopeFor === user.user_id && (
                          <div className="rbac-confirm-strip warning">
                            <span>هل تريد بالتأكيد استبدال دور «{roleLabels[role]}» بدور «مسؤول عائلة»؟</span>
                            <button type="button" className="confirm" disabled={busyUserId === user.user_id} onClick={() => void addFamilyScope(user)}>{busyUserId === user.user_id ? '…' : 'نعم، تغيير الدور'}</button>
                            <button type="button" onClick={() => setConfirmFamilyScopeFor(null)}>إلغاء</button>
                          </div>
                        )}

                        <button
                          type="button"
                          className="primary"
                          disabled={!scopeFamilyId || busyUserId === user.user_id || confirmFamilyScopeFor === user.user_id}
                          onClick={() => void addFamilyScope(user)}
                        >
                          {busyUserId === user.user_id ? 'جارٍ الحفظ…' : role === 'family_moderator' ? 'إضافة العائلة إلى النطاق' : 'تعيين مسؤول عائلة'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      ) : <div className="empty-state compact">لا توجد حسابات مؤكدة مطابقة للبحث.</div>}

      {hasMore && !loading && <button type="button" className="admin-users-more" disabled={loadingMore} onClick={() => void fetchPage(query, rows.length, true)}>{loadingMore ? 'جارٍ التحميل…' : 'عرض المزيد'}</button>}
    </section>
  )
}
