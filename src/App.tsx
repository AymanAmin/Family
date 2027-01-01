import { isMine, PENDING_CHANGED, usePending, withEdits } from './lib/pending'
import PendingNotice from './components/PendingNotice'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { getApplicationUrl, supabase, supabaseConfiguration } from './lib/supabase'
import { publishesDirectly } from './lib/roles'
import RecordEditButton from './components/RecordEditButton'
import PersonFamilyMemberships from './components/PersonFamilyMemberships'
import PeoplePicker from './components/PeoplePicker'
import EventPeopleFields, { eventParticipantPayload, eventParticipantsRequired } from './components/EventPeopleFields'
import { PersonVerifiedBadge } from './components/VerifiedBadge'
import NubianScene from './components/NubianScene'
import PersonArea from './components/PersonArea'
import MyPerson from './components/MyPerson'
import PersonEvents from './components/PersonEvents'
import AppearanceSetting from './components/AppearanceSetting'
import { readSaved, save } from './lib/savedData'
import { keep, known, knownPersonName, loadPerson } from './lib/profileData'
import { fetchPeoplePage } from './lib/directoryData'
import { ThanksBand } from './components/ThanksScreen'
import { MyFamilyCard } from './components/MyFamilyHost'
import { onLinkChange } from './lib/familyQuestions'
import { AreaNewsBand } from './components/AreaNewsHost'
import { MemoriesBand } from './components/MemoriesHost'
import ReportButton from './components/ReportButton'
import { DepartedBand } from './components/DepartedHost'
import BackupReminder from './components/BackupReminder'
import NewsStory, { type Story } from './components/NewsStory'
import GazetteMasthead from './components/GazetteMasthead'
import { ADD_EVENT } from './lib/help'
import { HeritageIcon, Portrait } from './components/Heritage'
import ModerationRequestDetails from './components/ModerationRequestDetails'

const DirectoryScreen = lazy(() => import('./components/DirectoryScreen'))
const NewsScreen = lazy(() => import('./components/NewsScreen'))
const LineageSummaryCard = lazy(() => import('./components/LineageSummaryCard'))
const KinshipNetwork = lazy(() => import('./components/KinshipNetwork'))
const FamilyMembersPanel = lazy(() => import('./components/FamilyMembersPanel'))
const PersonFamilyOverview = lazy(() => import('./components/PersonFamilyOverview'))
const FamilyQuickAddPerson = lazy(() => import('./components/FamilyQuickAddPerson'))
const Phase3AdminQueue = lazy(() => import('./components/Phase3AdminQueue'))
const DuplicatePersonCheck = lazy(() => import('./components/DuplicatePersonCheck'))
const FamilyTreeScreen = lazy(() => import('./components/FamilyTreeScreen'))
const AdminUserRoles = lazy(() => import('./components/AdminUserRoles'))
const AdminContributorStats = lazy(() => import('./components/AdminContributorStats'))
const PhotoRequests = lazy(() => import('./components/PhotoRequests'))
const ContentReports = lazy(() => import('./components/ContentReports'))
const DeleteAccount = lazy(() => import('./components/DeleteAccount'))
const QuickNews = lazy(() => import('./components/QuickNews'))
const AdminVisits = lazy(() => import('./components/AdminVisits'))
const MySubmissionActivity = lazy(() => import('./components/MySubmissionActivity'))
const DirectRelationshipManager = lazy(() => import('./components/DirectRelationshipManager'))
const RelationshipChangeQueue = lazy(() => import('./components/RelationshipChangeQueue'))
const FamilyPicker = lazy(() => import('./components/FamilyPicker'))
import './details.css'
import './nasab-inspired.css'

type AuthMode = 'signin' | 'signup' | 'forgot' | 'recovery'
type View = 'home' | 'news' | 'search' | 'tree' | 'add' | 'admin' | 'person' | 'family' | 'account'
type AddMode = 'family' | 'person' | 'event' | 'relationship'
type AdminTab = 'requests' | 'edits' | 'activity' | 'visits' | 'users'
type MessageTone = 'info' | 'success' | 'error'
type PlatformStats = { approved_families: number; approved_people: number; approved_events: number; updated_at: string }
type RecordStatus = 'pending' | 'approved' | 'rejected'

type Profile = {
  id: string
  display_name: string | null
  avatar_url: string | null
  email: string | null
  role: string
  is_primary_admin: boolean
  linked_person_id: string | null
}

type Family = {
  id: string
  name: string
  description: string | null
  origin_place: string | null
  status: RecordStatus
  created_by: string
  created_at: string
}

type RelatedFamily = { name?: string } | { name?: string }[] | null

type Person = {
  id: string
  full_name: string
  gender: 'male' | 'female' | null
  birth_year: number | null
  is_deceased: boolean
  death_date: string | null
  description: string | null
  status: RecordStatus
  family_id: string | null
  families?: RelatedFamily
  created_by: string
  created_at: string
  /** Only the name is known yet; the full record is on its way. */
  partial?: boolean
}

type RelatedPerson =
  | { id?: string; full_name?: string }
  | { id?: string; full_name?: string }[]
  | null

type PersonRelationship = {
  id: string
  source_person_id: string
  target_person_id: string
  relation_type: string
  notes: string | null
  status: RecordStatus
  source?: RelatedPerson
  target?: RelatedPerson
  created_at: string
}

type AccountLinkRequest = {
  id: string
  person_id: string
  status: RecordStatus
  note: string | null
  people?: RelatedPerson
  created_at: string
}

type EventPersonMention = {
  event_id: string
  participant_role: string
  people?: RelatedPerson
}

type CommunityEvent = {
  id: string
  event_type: string
  title: string
  description: string | null
  event_date: string | null
  location_name: string | null
  status: RecordStatus
  family_id: string | null
  families?: RelatedFamily
  mentions?: EventPersonMention[]
  created_by: string
  created_at: string
}

type PendingRecord = {
  id: string
  title: string
  subtitle: string
  table: 'families' | 'people' | 'events' | 'person_relationships' | 'account_link_requests'
  created_at: string
}

type PendingFeedRow = {
  id: string
  table_name: PendingRecord['table']
  title: string
  subtitle: string
  created_at: string
}

const PENDING_PAGE_SIZE = 15

const eventLabels: Record<string, string> = {
  death: 'وفاة وعزاء',
  wedding: 'زواج',
  birth: 'مولود',
  naming: 'سماية',
  graduation: 'تخرج ونجاح',
  general: 'خبر عائلي',
  other: 'أخرى',
}

const relationshipLabels: Record<string, string> = {
  parent: 'والد أو والدة',
  child: 'ابن أو ابنة',
  spouse: 'زوج أو زوجة',
  sibling: 'أخ أو أخت',
  guardian: 'ولي أو وصي',
  other: 'صلة أخرى',
}

const inverseRelationshipLabels: Record<string, string> = {
  parent: 'ابن أو ابنة',
  child: 'والد أو والدة',
  spouse: 'زوج أو زوجة',
  sibling: 'أخ أو أخت',
  guardian: 'تحت الوصاية',
  other: 'صلة أخرى',
}

const viewTitles: Record<View, string> = {
  home: 'صلة القرابة',
  news: 'الأخبار والمناسبات',
  search: 'دليل الأهالي',
  tree: 'شجرة العائلة',
  add: 'إضافة جديدة',
  admin: 'لوحة الإدارة',
  person: 'الملف الشخصي',
  family: 'ملف الأسرة',
  account: 'حسابي',
}

const roleLabels: Record<string, string> = {
  member: 'عضو',
  verified_member: 'عضو موثّق',
  family_moderator: 'مسؤول عائلة',
  trusted_contributor: 'مساهم مباشر',
  content_moderator: 'مشرف محتوى',
  admin: 'مدير',
  super_admin: 'المدير الأعلى',
}

function familyName(value: RelatedFamily): string {
  if (!value) return ''
  if (Array.isArray(value)) return value[0]?.name ?? ''
  return value.name ?? ''
}

function personName(value: RelatedPerson): string {
  if (!value) return ''
  if (Array.isArray(value)) return value[0]?.full_name ?? ''
  return value.full_name ?? ''
}

function personId(value: RelatedPerson): string {
  if (!value) return ''
  if (Array.isArray(value)) return value[0]?.id ?? ''
  return value.id ?? ''
}

type SavedHome = { families: Family[]; people: Person[]; events: CommunityEvent[]; stats: PlatformStats | null }

function toStory(item: CommunityEvent): Story {
  return {
    id: item.id, event_type: item.event_type, title: item.title, description: item.description, event_date: item.event_date,
    location_name: item.location_name, family_id: item.family_id, family_name: familyName(item.families) || null, created_by: item.created_by,
    people: (item.mentions ?? []).map((mention) => ({ id: personId(mention.people), name: personName(mention.people) })).filter((person) => person.name),
  }
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'غير محدد'
  return new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value))
}

function friendlyError(message: string): string {
  const value = message.toLowerCase()
  if (value.includes('invalid login credentials')) return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
  if (value.includes('email not confirmed')) return 'فعّل بريدك الإلكتروني أولًا من الرسالة التي وصلتك.'
  if (value.includes('user already registered')) return 'يوجد حساب مسجل بهذا البريد.'
  if (value.includes('password should be at least')) return 'يجب ألا تقل كلمة المرور عن 8 أحرف.'
  if (value.includes('relation') && value.includes('does not exist')) return 'قاعدة بيانات المنصة لم تُجهّز بعد.'
  if (value.includes('schema cache')) return 'جداول المنصة لم تُنشأ في Supabase بعد.'
  return message || 'تعذر إكمال العملية.'
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21">
      <path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.4-.18-2.06H12v3.9h5.38a4.6 4.6 0 0 1-2 3.02v2.53h3.24c1.9-1.75 2.98-4.33 2.98-7.39Z" />
      <path fill="#34A853" d="M12 22c2.7 0 4.98-.9 6.64-2.38l-3.24-2.53c-.9.6-2.05.96-3.4.96-2.61 0-4.82-1.76-5.61-4.13H3.04v2.61A10 10 0 0 0 12 22Z" />
      <path fill="#FBBC05" d="M6.39 13.92A6 6 0 0 1 6.08 12c0-.67.12-1.32.31-1.92V7.47H3.04A10 10 0 0 0 2 12c0 1.61.39 3.14 1.04 4.53l3.35-2.61Z" />
      <path fill="#EA4335" d="M12 5.95c1.47 0 2.79.5 3.83 1.5l2.88-2.88A9.66 9.66 0 0 0 12 2a10 10 0 0 0-8.96 5.47l3.35 2.61C7.18 7.71 9.39 5.95 12 5.95Z" />
    </svg>
  )
}

function LazyPanelFallback() {
  return <div className="lazy-panel-skeleton" aria-label="جارٍ تحميل الجزء المطلوب" />
}

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [sessionLoading, setSessionLoading] = useState(true)
  const [savedHome] = useState(() => readSaved<SavedHome>('home'))
  const [dataLoading, setDataLoading] = useState(!savedHome)
  const [schemaReady, setSchemaReady] = useState(true)
  const [view, setView] = useState<View>('home')
  const [routeReady, setRouteReady] = useState(false)
  const [directoryLaunchTerm, setDirectoryLaunchTerm] = useState('')
  const [treeLaunchPersonId, setTreeLaunchPersonId] = useState<string | null>(null)
  const [keptScreens, setKeptScreens] = useState({ news: false, search: false, tree: false })
  const [screenEpochs, setScreenEpochs] = useState({ news: 0, search: 0, tree: 0 })
  const screenScrollRef = useRef<Partial<Record<View, number>>>({})
  const personHistoryCacheRef = useRef(new Map<string, { person: Person; relationships: PersonRelationship[] }>())
  const familyHistoryCacheRef = useRef(new Map<string, Family>())
  const [authMode, setAuthMode] = useState<AuthMode>('signin')
  const [addMode, setAddMode] = useState<AddMode>('family')
  const [adminTab, setAdminTab] = useState<AdminTab>('requests')
  const [quickNewsOpen, setQuickNewsOpen] = useState(false)
  const [personTab, setPersonTab] = useState<'family' | 'lineage' | 'news'>('family')
  const [message, setMessage] = useState('')
  const [messageTone, setMessageTone] = useState<MessageTone>('info')
  const [busy, setBusy] = useState(false)

  const [families, setFamilies] = useState<Family[]>(savedHome?.families ?? [])
  const [people, setPeople] = useState<Person[]>(savedHome?.people ?? [])
  const [events, setEvents] = useState<CommunityEvent[]>(savedHome?.events ?? [])
  const [platformStats, setPlatformStats] = useState<PlatformStats | null>(savedHome?.stats ?? null)
  const [pending, setPending] = useState<PendingRecord[]>([])
  const [pendingHasMore, setPendingHasMore] = useState(false)
  const [pendingLoadingMore, setPendingLoadingMore] = useState(false)
  const [selectedPerson, setSelectedPerson] = useState<Person | null>(null)
  const [selectedFamily, setSelectedFamily] = useState<Family | null>(null)
  const [relationships, setRelationships] = useState<PersonRelationship[]>([])
  const [relationsLoading, setRelationsLoading] = useState(false)
  const [relationshipRefresh, setRelationshipRefresh] = useState(0)
  const openPersonRef = useRef('')
  openPersonRef.current = selectedPerson?.id ?? ''
  const [relationshipSyncBusy, setRelationshipSyncBusy] = useState(false)
  const [linkVersion, setLinkVersion] = useState(0)
  const [ownLinkRequest, setOwnLinkRequest] = useState<AccountLinkRequest | null>(null)

  const [searchTerm, setSearchTerm] = useState('')
  const [directoryInitialTab, setDirectoryInitialTab] = useState<'all' | 'people' | 'families'>('all')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fullName, setFullName] = useState('')

  const [familyForm, setFamilyForm] = useState({ name: '', origin_place: '', description: '' })
  const [personForm, setPersonForm] = useState({ full_name: '', family_id: '', gender: '', birth_year: '', is_deceased: false, death_date: '', description: '' })
  const [personRelationForm, setPersonRelationForm] = useState({ relation_type: '', related_person_id: '', notes: '' })
  const [eventForm, setEventForm] = useState({ event_type: 'general', title: '', family_id: '', event_date: '', location_name: '', description: '' })
  const [eventPeopleForm, setEventPeopleForm] = useState({ primary_person_id: '', secondary_person_id: '' })
  const [relationshipForm, setRelationshipForm] = useState({ source_person_id: '', relation_type: 'parent', target_person_id: '', notes: '' })

  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin'
  const publishes = publishesDirectly(profile?.role)
  const canModerate = profile?.role === 'family_moderator' || profile?.role === 'content_moderator' || isAdmin

  const showMessage = useCallback((text: string, tone: MessageTone = 'info') => {
    setMessage(text)
    setMessageTone(tone)
  }, [])

  const loadProfile = useCallback(async (activeSession: Session | null) => {
    if (!supabase || !activeSession?.user) {
      setProfile(null)
      return
    }

    const { data, error } = await supabase
      .from('profiles')
      .select('id,email,display_name,avatar_url,role,is_primary_admin,linked_person_id')
      .eq('id', activeSession.user.id)
      .maybeSingle()

    if (error) {
      if (error.message.toLowerCase().includes('schema cache') || error.message.toLowerCase().includes('does not exist')) {
        setSchemaReady(false)
      }
      setProfile(null)
      return
    }

    setProfile(data as Profile | null)
  }, [])

  const loadCommunityData = useCallback(async () => {
    if (!supabase) {
      setSchemaReady(false)
      setDataLoading(false)
      return
    }

    const [familyResult, peopleResult, eventResult, statsResult] = await Promise.all([
      supabase.from('families').select('id,name,description,origin_place,status,created_by,created_at').order('created_at', { ascending: false }).limit(8),
      supabase.from('people').select('id,full_name,gender,birth_year,is_deceased,death_date,description,status,family_id,created_by,created_at,families(name)').order('created_at', { ascending: false }).limit(8),
      supabase.from('events').select('id,event_type,title,description,event_date,location_name,status,family_id,created_by,created_at,families(name)').not('event_type', 'in', '(memory,community)').order('event_date', { ascending: false, nullsFirst: false }).limit(8),
      supabase.rpc('get_public_platform_stats'),
    ])

    const firstError = familyResult.error || peopleResult.error || eventResult.error
    if (firstError) {
      const lowered = firstError.message.toLowerCase()
      setSchemaReady(!(lowered.includes('schema cache') || lowered.includes('does not exist') || firstError.code === 'PGRST205'))
      setDataLoading(false)
      return
    }

    setSchemaReady(true)
    setFamilies((familyResult.data ?? []) as Family[])
    setPeople((peopleResult.data ?? []) as Person[])

    const baseEvents = (eventResult.data ?? []) as CommunityEvent[]
    let hydratedEvents = baseEvents
    const eventIds = baseEvents.map((item) => item.id)
    if (eventIds.length) {
      const mentionResult = await supabase
        .from('event_people')
        .select('event_id,participant_role,people(id,full_name)')
        .in('event_id', eventIds)
        .order('sort_order')
      if (!mentionResult.error) {
        const byEvent = new Map<string, EventPersonMention[]>()
        for (const row of (mentionResult.data ?? []) as EventPersonMention[]) {
          const bucket = byEvent.get(row.event_id) ?? []
          bucket.push(row)
          byEvent.set(row.event_id, bucket)
        }
        hydratedEvents = baseEvents.map((item) => ({ ...item, mentions: byEvent.get(item.id) ?? [] }))
      }
    }
    setEvents(hydratedEvents)
    const statsRow = ((Array.isArray(statsResult.data) ? statsResult.data[0] : null) ?? null) as PlatformStats | null
    if (statsRow) setPlatformStats(statsRow)
    const approved = <T extends { status: string }>(rows: T[]) => rows.filter((row) => row.status === 'approved')
    save('home', {
      families: approved((familyResult.data ?? []) as Family[]), people: approved((peopleResult.data ?? []) as Person[]),
      events: approved(hydratedEvents), stats: statsRow,
    } satisfies SavedHome)
    setDataLoading(false)
  }, [])

  // Something he sent was added, accepted or rejected: what is on screen follows.
  useEffect(() => {
    const again = () => { void loadCommunityData(); setRelationshipRefresh((value) => value + 1); const id = openPersonRef.current; if (id) void loadPerson(id).then(({ data }) => { if (data) setSelectedPerson((current) => current?.id === id ? data as Person : current) }) }
    window.addEventListener(PENDING_CHANGED, again)
    return () => window.removeEventListener(PENDING_CHANGED, again)
  }, [loadCommunityData])

  // Fetch the other screens' code and first page while the reader is still on the first one.
  useEffect(() => {
    if (dataLoading || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return
    const timer = window.setTimeout(() => {
      void Promise.all([
        import('./components/DirectoryScreen'), import('./components/NewsScreen'), import('./components/PersonFamilyOverview'), import('./components/FamilyTreeScreen'),
        fetchPeoplePage(0, ''),
      ]).catch((): void => undefined)
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [dataLoading])

  const loadPending = useCallback(async (offset = 0, append = false) => {
    if (!supabase || !canModerate) {
      setPending([])
      setPendingHasMore(false)
      setPendingLoadingMore(false)
      return
    }

    if (append) setPendingLoadingMore(true)

    const feedResult = await supabase.rpc('list_pending_moderation_feed', {
      p_limit: PENDING_PAGE_SIZE + 1,
      p_offset: offset,
    })

    if (!feedResult.error) {
      const received = (feedResult.data ?? []) as PendingFeedRow[]
      const page = received.slice(0, PENDING_PAGE_SIZE).map((item): PendingRecord => ({
        id: item.id,
        title: item.title,
        subtitle: item.subtitle === 'memory' ? 'ذكرى' : item.subtitle === 'community' ? 'خبر عام' : item.subtitle,
        table: item.table_name,
        created_at: item.created_at,
      }))
      setPendingHasMore(received.length > PENDING_PAGE_SIZE)
      setPending((current) => append ? [...current, ...page] : page)
      setPendingLoadingMore(false)
      return
    }

    // Compatibility fallback until migration 015 is applied. It is deliberately capped.
    if (offset > 0) {
      setPendingHasMore(false)
      setPendingLoadingMore(false)
      return
    }

    const [familyResult, peopleResult, eventResult, relationshipResult, linkResult] = await Promise.all([
      supabase.from('families').select('id,name,origin_place,created_at').eq('status', 'pending').order('created_at').limit(4),
      supabase.from('people').select('id,full_name,created_at,families(name)').eq('status', 'pending').order('created_at').limit(4),
      supabase.from('events').select('id,title,event_type,created_at').eq('status', 'pending').order('created_at').limit(4),
      supabase.from('person_relationships').select('id,relation_type,created_at,source:people!person_relationships_source_person_id_fkey(full_name),target:people!person_relationships_target_person_id_fkey(full_name)').eq('status', 'pending').order('created_at').limit(4),
      supabase.from('account_link_requests').select('id,created_at,people(full_name)').eq('status', 'pending').order('created_at').limit(4),
    ])

    const rows: PendingRecord[] = []
    for (const item of familyResult.data ?? []) rows.push({ id: item.id, title: item.name, subtitle: item.origin_place || 'عائلة جديدة', table: 'families', created_at: item.created_at })
    for (const item of peopleResult.data ?? []) rows.push({ id: item.id, title: item.full_name, subtitle: familyName(item.families as RelatedFamily) || 'شخص جديد', table: 'people', created_at: item.created_at })
    for (const item of eventResult.data ?? []) rows.push({ id: item.id, title: item.title, subtitle: eventLabels[item.event_type] || (item.event_type === 'memory' ? 'ذكرى' : item.event_type === 'community' ? 'خبر عام' : item.event_type), table: 'events', created_at: item.created_at })
    for (const item of relationshipResult.data ?? []) {
      const source = personName(item.source as RelatedPerson) || 'شخص أول'
      const target = personName(item.target as RelatedPerson) || 'شخص ثانٍ'
      rows.push({ id: item.id, title: `${source} — ${target}`, subtitle: relationshipLabels[item.relation_type] || item.relation_type, table: 'person_relationships', created_at: item.created_at })
    }
    for (const item of linkResult.data ?? []) rows.push({ id: item.id, title: personName(item.people as RelatedPerson) || 'طلب ربط حساب', subtitle: 'طلب إثبات أن الحساب يعود لهذا الشخص', table: 'account_link_requests', created_at: item.created_at })

    setPending(rows.sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(0, PENDING_PAGE_SIZE))
    setPendingHasMore(false)
    setPendingLoadingMore(false)
  }, [canModerate])

  function keepScreen(target: View) {
    if (target !== 'news' && target !== 'search' && target !== 'tree') return
    setKeptScreens((current) => current[target] ? current : { ...current, [target]: true })
  }

  function rememberCurrentScroll() {
    screenScrollRef.current[view] = window.scrollY
  }

  function navigateFresh(
    target: View,
    options: {
      directoryTerm?: string
      directoryTab?: 'all' | 'people' | 'families'
      treePersonId?: string | null
    } = {},
  ) {
    rememberCurrentScroll()

    if (target === 'search') {
      setDirectoryLaunchTerm(options.directoryTerm ?? '')
      if (options.directoryTab) setDirectoryInitialTab(options.directoryTab)
    }
    if (target === 'tree') {
      setTreeLaunchPersonId(options.treePersonId ?? profile?.linked_person_id ?? selectedPerson?.id ?? null)
    }

    if (target === 'news' || target === 'search' || target === 'tree') {
      keepScreen(target)
      setScreenEpochs((current) => ({ ...current, [target]: current[target] + 1 }))
    }

    if (target === 'home') void loadCommunityData()
    if (target === 'admin') void loadPending()
    if (target === 'account' && session) void loadProfile(session)

    setView(target)
    window.requestAnimationFrame(() => window.scrollTo({ top: 0, left: 0, behavior: 'auto' }))
  }

  function restoreCachedView(target: View, historyScrollY?: number) {
    rememberCurrentScroll()
    keepScreen(target)
    setView(target)
    const top = typeof historyScrollY === 'number'
      ? historyScrollY
      : (screenScrollRef.current[target] ?? 0)
    window.requestAnimationFrame(() => window.scrollTo({ top, left: 0, behavior: 'auto' }))
  }

  function goBackCached(fallback: View) {
    const state = window.history.state as { __familyDepth?: number } | null
    if (typeof state?.__familyDepth === 'number' && state.__familyDepth > 0) {
      window.history.back()
      return
    }
    restoreCachedView(fallback)
  }

  useEffect(() => {
    if (view === 'news' || view === 'search' || view === 'tree') keepScreen(view)
  }, [view])

  useEffect(() => {
    if (!supabase) {
      setSessionLoading(false)
      void loadCommunityData()
      return
    }

    let mounted = true
    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return
      setSession(data.session)
      setSessionLoading(false)
      void loadProfile(data.session)
    })

    const handleAuthChange = (event: AuthChangeEvent, nextSession: Session | null) => {
      if (!mounted) return
      setSession(nextSession)
      setSessionLoading(false)
      void loadProfile(nextSession)
      if (event === 'PASSWORD_RECOVERY') {
        setAuthMode('recovery')
        setView('home')
        showMessage('اكتب كلمة مرور جديدة لحسابك.', 'info')
      }
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange(handleAuthChange)
    void loadCommunityData()

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [loadCommunityData, loadProfile, showMessage])

  useEffect(() => {
    if (!routeReady || (view !== 'home' && view !== 'admin')) return
    void loadPending()
  }, [routeReady, view, loadPending])

  useEffect(() => {
    if (!supabase || !session) {
      setOwnLinkRequest(null)
      return
    }

    void supabase
      .from('account_link_requests')
      .select('id,person_id,status,note,created_at,people(id,full_name)')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => setOwnLinkRequest((data as AccountLinkRequest | null) ?? null))
  }, [session, profile?.linked_person_id, linkVersion])
  useEffect(() => onLinkChange(() => setLinkVersion((value) => value + 1)), [])

  useEffect(() => {
    if (routeReady || dataLoading || sessionLoading || !schemaReady) return
    let cancelled = false

    async function restoreRoute() {
      const rawHash = window.location.hash
      if (rawHash.startsWith('#access_token=') || rawHash.startsWith('#error=')) {
        if (!cancelled) setRouteReady(true)
        return
      }

      const route = decodeURIComponent(rawHash.replace(/^#\/?/, ''))
      const [target, id] = route.split('/')

      if (target === 'person' && id) {
        await openPersonById(id)
      } else if (target === 'family' && id) {
        await openFamilyById(id)
      } else if (target === 'tree') {
        setTreeLaunchPersonId(profile?.linked_person_id ?? selectedPerson?.id ?? null)
        setView('tree')
      } else if (target === 'news' || target === 'search' || target === 'add' || target === 'admin' || target === 'account') {
        setView(target as View)
      } else {
        setView('home')
      }

      if (!cancelled) setRouteReady(true)
    }

    void restoreRoute()
    return () => { cancelled = true }
  }, [routeReady, dataLoading, sessionLoading, schemaReady])

  useEffect(() => {
    if (!routeReady) return

    let route: string = view
    if (view === 'person' && selectedPerson?.id) route = `person/${selectedPerson.id}`
    if (view === 'family' && selectedFamily?.id) route = `family/${selectedFamily.id}`

    const nextHash = `#/${route}`
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash)
    }
  }, [routeReady, view, selectedPerson?.id, selectedFamily?.id])

  useEffect(() => {
    if (!routeReady) return

    const handleHistoryNavigation = (event: Event) => {
      const detail = (event as CustomEvent<{ direction?: 'back' | 'forward' | 'unknown'; scrollY?: number }>).detail
      const rawHash = window.location.hash
      if (!rawHash.startsWith('#/')) return

      const route = decodeURIComponent(rawHash.replace(/^#\/?/, ''))
      const [target, id] = route.split('/')
      const restore = detail?.direction !== 'forward'
      const scrollY = detail?.scrollY

      if (target === 'person' && id) {
        void openPersonById(id, { restore, scrollY })
        return
      }
      if (target === 'family' && id) {
        void openFamilyById(id, { restore, scrollY })
        return
      }

      const nextView: View = target === 'news' || target === 'search' || target === 'tree' || target === 'add' || target === 'admin' || target === 'account'
        ? target
        : 'home'

      if (restore) {
        restoreCachedView(nextView, scrollY)
      } else {
        navigateFresh(nextView, {
          directoryTerm: nextView === 'search' ? directoryLaunchTerm : undefined,
          directoryTab: nextView === 'search' ? directoryInitialTab : undefined,
          treePersonId: nextView === 'tree' ? treeLaunchPersonId : undefined,
        })
      }
    }

    window.addEventListener('sila:history-navigation', handleHistoryNavigation as EventListener)
    return () => window.removeEventListener('sila:history-navigation', handleHistoryNavigation as EventListener)
  }, [routeReady, view, directoryLaunchTerm, directoryInitialTab, treeLaunchPersonId, profile?.linked_person_id, selectedPerson?.id])

  const visibleFamilies = useMemo(() => families.filter((item) => item.status === 'approved' || item.status === 'pending'), [families])
  const waiting = usePending()
  const approvedPeople = useMemo(() => people.filter(isMine).map((item) => withEdits('people', item)), [people, waiting])
  const approvedEvents = useMemo(() => events.filter(isMine).map((item) => withEdits('events', item)), [events, waiting])

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return showMessage('تعذر الاتصال بخدمة الحسابات.', 'error')
    const normalizedEmail = email.trim().toLowerCase()
    if (!normalizedEmail) return showMessage('أدخل البريد الإلكتروني.', 'error')

    setBusy(true)
    if (authMode === 'forgot') {
      const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, { redirectTo: getApplicationUrl() })
      setBusy(false)
      return error
        ? showMessage(friendlyError(error.message), 'error')
        : showMessage('أرسلنا رابط استعادة كلمة المرور إلى بريدك.', 'success')
    }

    if (password.length < 8) {
      setBusy(false)
      return showMessage('يجب ألا تقل كلمة المرور عن 8 أحرف.', 'error')
    }

    if (authMode === 'signup') {
      if (fullName.trim().length < 3) {
        setBusy(false)
        return showMessage('اكتب اسمك الكامل.', 'error')
      }
      if (password !== confirmPassword) {
        setBusy(false)
        return showMessage('كلمتا المرور غير متطابقتين.', 'error')
      }
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: { emailRedirectTo: getApplicationUrl(), data: { full_name: fullName.trim() } },
      })
      setBusy(false)
      if (error) return showMessage(friendlyError(error.message), 'error')
      return showMessage(data.session ? 'تم إنشاء الحساب وتسجيل الدخول.' : 'تم إنشاء الحساب. افتح رسالة تفعيل البريد ثم سجّل الدخول.', 'success')
    }

    if (authMode === 'recovery') {
      if (password !== confirmPassword) {
        setBusy(false)
        return showMessage('كلمتا المرور غير متطابقتين.', 'error')
      }
      const { error } = await supabase.auth.updateUser({ password })
      setBusy(false)
      if (error) return showMessage(friendlyError(error.message), 'error')
      setAuthMode('signin')
      return showMessage('تم تغيير كلمة المرور بنجاح.', 'success')
    }

    const { error } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password })
    setBusy(false)
    if (error) return showMessage(friendlyError(error.message), 'error')
    setPassword('')
    showMessage('تم تسجيل الدخول بنجاح.', 'success')
  }

  async function signInWithGoogle() {
    if (!supabase || !supabaseConfiguration.isComplete) return showMessage('إعداد Google غير مكتمل.', 'error')
    setBusy(true)
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: getApplicationUrl(), scopes: 'openid email profile' } })
    if (error) {
      setBusy(false)
      showMessage(friendlyError(error.message), 'error')
    }
  }

  async function signOut() {
    if (!supabase) return
    setBusy(true)
    await supabase.auth.signOut()
    setBusy(false)
    setProfile(null)
    setView('home')
  }

  async function runSearch(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault()
    if (!schemaReady) return
    navigateFresh('search', { directoryTerm: searchTerm, directoryTab: 'all' })
  }

  function requireAccount(): boolean {
    if (session) return true
    setView('home')
    showMessage('سجّل الدخول أولًا لتقديم إضافة جديدة.', 'info')
    window.setTimeout(() => document.getElementById('auth-panel')?.scrollIntoView({ behavior: 'smooth' }), 50)
    return false
  }

  async function submitFamily(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !session || !requireAccount()) return
    if (familyForm.name.trim().length < 2) return showMessage('اكتب اسم العائلة.', 'error')
    setBusy(true)
    const directApproval = isAdmin
    const approvedAt = directApproval ? new Date().toISOString() : null
    const { error } = await supabase.from('families').insert({
      name: familyForm.name.trim(),
      origin_place: familyForm.origin_place.trim() || null,
      description: familyForm.description.trim() || null,
      created_by: session.user.id,
      status: directApproval ? 'approved' : 'pending',
      approved_by: directApproval ? session.user.id : null,
      approved_at: approvedAt,
    })
    setBusy(false)
    if (error) return showMessage(friendlyError(error.message), 'error')
    setFamilyForm({ name: '', origin_place: '', description: '' })
    showMessage(isAdmin ? 'تمت إضافة العائلة واعتمادها مباشرة.' : 'تم إرسال العائلة للمراجعة. لن تظهر للعامة قبل الاعتماد.', 'success')
    void loadCommunityData()
  }

  async function submitPerson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !session || !requireAccount()) return
    if (personForm.full_name.trim().length < 3) return showMessage('اكتب الاسم الكامل.', 'error')

    const relationType = personRelationForm.relation_type
    const relatedPersonId = personRelationForm.related_person_id
    if (relationType && !relatedPersonId) return showMessage('اختر الشخص المرتبط بصلة القرابة أو اختر «بدون صلة الآن».', 'error')

    setBusy(true)
    const directApproval = isAdmin
    const approvedAt = directApproval ? new Date().toISOString() : null

    let inheritedPrimaryFamilyId = ''
    let inheritedFamilyIds: string[] = []

    if (relationType === 'child' && relatedPersonId) {
      const [fatherResult, membershipsResult] = await Promise.all([
        supabase
          .from('people')
          .select('id,gender,family_id')
          .eq('id', relatedPersonId)
          .eq('status', 'approved')
          .maybeSingle(),
        supabase
          .from('person_family_memberships')
          .select('family_id,is_primary')
          .eq('person_id', relatedPersonId)
          .eq('status', 'approved'),
      ])

      if (fatherResult.error) {
        setBusy(false)
        return showMessage(friendlyError(fatherResult.error.message), 'error')
      }
      if (!fatherResult.data) {
        setBusy(false)
        return showMessage('تعذر العثور على سجل الأب المختار.', 'error')
      }
      if (fatherResult.data.gender === 'female') {
        setBusy(false)
        return showMessage('عند اختيار «ابن أو ابنة» اختر سجل الأب حتى يتم توريث عوائل جهة الأب تلقائيًا.', 'error')
      }

      const fatherMemberships = membershipsResult.error ? [] : (membershipsResult.data ?? [])
      const primaryMembership = fatherMemberships.find((item) => item.is_primary)
      inheritedPrimaryFamilyId = fatherResult.data.family_id || primaryMembership?.family_id || fatherMemberships[0]?.family_id || ''
      inheritedFamilyIds = Array.from(new Set([
        ...(fatherResult.data.family_id ? [fatherResult.data.family_id] : []),
        ...fatherMemberships.map((item) => item.family_id).filter(Boolean),
      ]))
    }

    const effectiveFamilyId = personForm.family_id || inheritedPrimaryFamilyId || ''
    const { data: newPerson, error } = await supabase.from('people').insert({
      full_name: personForm.full_name.trim(),
      family_id: effectiveFamilyId || null,
      gender: personForm.gender || null,
      birth_year: personForm.birth_year ? Number(personForm.birth_year) : null,
      is_deceased: personForm.is_deceased,
      death_date: personForm.is_deceased && personForm.death_date ? personForm.death_date : null,
      description: personForm.description.trim() || null,
      created_by: session.user.id,
      status: directApproval ? 'approved' : 'pending',
      approved_by: directApproval ? session.user.id : null,
      approved_at: approvedAt,
    }).select('id').single()

    if (error) {
      setBusy(false)
      return showMessage(friendlyError(error.message), 'error')
    }

    if (newPerson?.id) {
      const membershipRows: Array<Record<string, unknown>> = []
      if (effectiveFamilyId) {
        membershipRows.push({
          person_id: newPerson.id,
          family_id: effectiveFamilyId,
          membership_type: 'birth',
          is_primary: true,
          status: directApproval ? 'approved' : 'pending',
          created_by: session.user.id,
          approved_by: directApproval ? session.user.id : null,
          approved_at: approvedAt,
        })
      }

      if (relationType === 'child' && relatedPersonId) {
        inheritedFamilyIds
          .filter((familyId) => familyId && familyId !== effectiveFamilyId)
          .forEach((familyId) => membershipRows.push({
            person_id: newPerson.id,
            family_id: familyId,
            membership_type: 'paternal',
            is_primary: false,
            notes: 'أضيفت تلقائيًا من عوائل الأب عند تسجيل ابن أو ابنة',
            status: directApproval ? 'approved' : 'pending',
            created_by: session.user.id,
            approved_by: directApproval ? session.user.id : null,
            approved_at: approvedAt,
          }))
      }

      if (membershipRows.length) {
        const { error: membershipError } = await supabase.from('person_family_memberships').insert(membershipRows)
        if (membershipError && !membershipError.message.toLowerCase().includes('does not exist')) {
          setBusy(false)
          return showMessage(`تم إنشاء الشخص، لكن تعذر حفظ بعض الانتماءات العائلية: ${friendlyError(membershipError.message)}`, 'error')
        }
      }

      if (relationType && relatedPersonId) {
        const { error: relationshipError } = await supabase.from('person_relationships').insert({
          source_person_id: newPerson.id,
          target_person_id: relatedPersonId,
          relation_type: relationType,
          notes: personRelationForm.notes.trim() || null,
          created_by: session.user.id,
          status: directApproval ? 'approved' : 'pending',
          approved_by: directApproval ? session.user.id : null,
          approved_at: approvedAt,
        })
        if (relationshipError) {
          setBusy(false)
          return showMessage(`تم إنشاء الشخص، لكن تعذر حفظ صلة القرابة: ${friendlyError(relationshipError.message)}`, 'error')
        }
      }
    }

    setBusy(false)
    setPersonForm({ full_name: '', family_id: '', gender: '', birth_year: '', is_deceased: false, death_date: '', description: '' })
    setPersonRelationForm({ relation_type: '', related_person_id: '', notes: '' })

    if (relationType === 'child') {
      showMessage(
        publishes
          ? 'تمت إضافة الشخص وصلة الابن/الابنة ونسخ عوائل الأب واعتمادها مباشرة.'
          : 'أضفناه في مكانه، وتراه أنت فقط حتى توافق الإدارة.',
        'success',
      )
    } else if (relationType) {
      showMessage(
        publishes ? 'تمت إضافة الشخص وصلة القرابة واعتمادهما مباشرة.' : 'أضفناه في مكانه، وتراه أنت فقط حتى توافق الإدارة.',
        'success',
      )
    } else {
      showMessage(publishes ? 'تمت إضافة الشخص واعتماده مباشرة.' : 'أضفنا الشخص، وتراه أنت فقط حتى توافق الإدارة.', 'success')
    }
    void loadCommunityData()
    void loadPending()
  }

  async function submitEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !session || !requireAccount()) return
    if (eventForm.title.trim().length < 3) return showMessage('اكتب عنوان المناسبة.', 'error')
    if (eventParticipantsRequired(eventForm.event_type) && !eventPeopleForm.primary_person_id) return showMessage('اختر الشخص المرتبط بالمناسبة.', 'error')
    if (eventForm.event_type === 'wedding' && !eventPeopleForm.secondary_person_id) return showMessage('اختر الشخصين المرتبطين بالزواج.', 'error')
    const participants = eventParticipantPayload(eventForm.event_type, eventPeopleForm.primary_person_id, eventPeopleForm.secondary_person_id)
    setBusy(true)
    const { error } = await supabase.rpc('create_event_with_people', {
      p_event_type: eventForm.event_type,
      p_title: eventForm.title.trim(),
      p_family_id: eventForm.family_id || null,
      p_event_date: eventForm.event_date || null,
      p_location_name: eventForm.location_name.trim() || null,
      p_description: eventForm.description.trim() || null,
      p_participants: participants,
    })
    setBusy(false)
    if (error) {
      if (error.message.toLowerCase().includes('does not exist')) return showMessage('شغّل migration رقم 020 في Supabase لتفعيل الإشارة إلى الأشخاص داخل المناسبات.', 'error')
      return showMessage(friendlyError(error.message), 'error')
    }
    setEventForm({ event_type: 'general', title: '', family_id: '', event_date: '', location_name: '', description: '' })
    setEventPeopleForm({ primary_person_id: '', secondary_person_id: '' })
    showMessage(publishes ? 'تمت إضافة المناسبة والأشخاص المشار إليهم واعتمادها مباشرة.' : 'أضفنا المناسبة، وتراها أنت فقط حتى توافق الإدارة.', 'success')
    void loadCommunityData()
  }

  function openFamily(item: Family, options: { restore?: boolean; scrollY?: number } = {}) {
    rememberCurrentScroll()
    familyHistoryCacheRef.current.set(item.id, item)
    setSelectedFamily(item)
    setView('family')
    const top = options.restore ? (options.scrollY ?? screenScrollRef.current.family ?? 0) : 0
    window.requestAnimationFrame(() => window.scrollTo({ top, left: 0, behavior: 'auto' }))
  }

  async function openFamilyById(id: string, options: { restore?: boolean; scrollY?: number } = {}) {
    if (options.restore) {
      const cached = familyHistoryCacheRef.current.get(id) ?? families.find((item) => item.id === id)
      if (cached) {
        openFamily(cached, options)
        return
      }
    }
    if (!supabase) return

    const { data, error } = await supabase
      .from('families')
      .select('id,name,description,origin_place,status,created_by,created_at')
      .eq('id', id)
      .maybeSingle()

    if (error) return showMessage(friendlyError(error.message), 'error')
    if (data) openFamily(data as Family, options)
  }

  async function openPerson(
    item: Person,
    options: { restore?: boolean; scrollY?: number; cachedRelationships?: PersonRelationship[] } = {},
  ) {
    if (item.id !== selectedPerson?.id) setPersonTab('family')
    rememberCurrentScroll()
    setSelectedPerson(item)
    setView('person')

    if (options.restore && options.cachedRelationships) {
      setRelationsLoading(false)
      setRelationships(options.cachedRelationships)
      const top = options.scrollY ?? screenScrollRef.current.person ?? 0
      window.requestAnimationFrame(() => window.scrollTo({ top, left: 0, behavior: 'auto' }))
      return
    }

    // Go to the top as the profile opens, not after its data arrives and the reader has started scrolling.
    if (!options.restore) window.requestAnimationFrame(() => window.scrollTo({ top: 0, left: 0, behavior: 'auto' }))
    setRelationsLoading(true)
    setRelationships([])
    if (!supabase) {
      setRelationsLoading(false)
      return
    }

    const { data, error } = await supabase
      .from('person_relationships')
      .select('id,source_person_id,target_person_id,relation_type,notes,status,created_at,source:people!person_relationships_source_person_id_fkey(id,full_name),target:people!person_relationships_target_person_id_fkey(id,full_name)')
      .or(`source_person_id.eq.${item.id},target_person_id.eq.${item.id}`)
      .order('created_at')

    setRelationsLoading(false)
    if (error) return showMessage(friendlyError(error.message), 'error')
    const resolvedRelationships = (data ?? []) as PersonRelationship[]
    setRelationships(resolvedRelationships)
    personHistoryCacheRef.current.set(item.id, { person: item, relationships: resolvedRelationships })
    if (!options.restore) return
    const top = options.scrollY ?? screenScrollRef.current.person ?? 0
    window.requestAnimationFrame(() => window.scrollTo({ top, left: 0, behavior: 'auto' }))
  }

  async function openPersonById(id: string, options: { restore?: boolean; scrollY?: number } = {}) {
    if (options.restore) {
      const cached = personHistoryCacheRef.current.get(id)
      if (cached) {
        await openPerson(cached.person, { ...options, cachedRelationships: cached.relationships })
        return
      }
    }
    if (!supabase) return

    // Open at once with whatever is known: the record seen before, or just the name that was tapped.
    const named = knownPersonName(id)
    const seen = personHistoryCacheRef.current.get(id)?.person ?? known<Person>(`person:${id}`) ?? (named ? {
      id, full_name: named.name, gender: named.gender, birth_year: null, is_deceased: false, death_date: null, description: null,
      status: 'approved', family_id: null, created_by: '', created_at: '', partial: true,
    } satisfies Person : null)
    if (seen) void openPerson(seen, options)
    else document.body.classList.add('is-opening')
    const { data, error } = await loadPerson(id)
    document.body.classList.remove('is-opening')
    if (error) {
      if (!seen || seen.partial) showMessage(friendlyError(error.message), 'error')
      return
    }
    if (!data) return
    const person = data as Person
    if (person.status === 'approved') keep(`person:${id}`, person)
    if (!seen) { await openPerson(person, options); return }
    setSelectedPerson((current) => current?.id === id ? person : current)
    const history = personHistoryCacheRef.current.get(id)
    if (history) history.person = person
  }

  async function resyncSelectedPersonRelationships() {
    if (!supabase || !selectedPerson || !isAdmin) return

    setRelationshipSyncBusy(true)
    const { data, error } = await supabase.rpc('resync_person_relationships', {
      p_person_id: selectedPerson.id,
    })
    setRelationshipSyncBusy(false)

    if (error) {
      if (error.message.toLowerCase().includes('does not exist')) {
        return showMessage('شغّل أحدث ملف supabase/SETUP.sql لتفعيل إعادة مزامنة العلاقات.', 'error')
      }
      return showMessage(friendlyError(error.message), 'error')
    }

    const summary = Array.isArray(data) ? data[0] : data
    const directCount = Number(summary?.direct_relationship_count ?? 0)
    const smartCount = Number(summary?.smart_relationship_count ?? 0)
    const extendedCount = Number(summary?.extended_relationship_count ?? 0)
    const removedCount = Number(summary?.removed_invalid_count ?? 0)

    setRelationshipRefresh((value) => value + 1)
    showMessage(
      `تمت إعادة مزامنة علاقات ${selectedPerson.full_name}: ${directCount} علاقة مباشرة، ${smartCount} علاقة في الشبكة الأساسية، ${extendedCount} علاقة ممتدة${removedCount ? `، وتم تنظيف ${removedCount} سجل غير صالح أو مكرر` : ''}.`,
      'success',
    )
  }

  async function submitRelationship(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !session || !requireAccount()) return
    if (!relationshipForm.source_person_id || !relationshipForm.target_person_id) return showMessage('اختر الشخصين.', 'error')
    if (relationshipForm.source_person_id === relationshipForm.target_person_id) return showMessage('لا يمكن ربط الشخص بنفسه.', 'error')

    setBusy(true)
    const directApproval = isAdmin
    const { data: saved, error } = await supabase.from('person_relationships').insert({
      source_person_id: relationshipForm.source_person_id,
      target_person_id: relationshipForm.target_person_id,
      relation_type: relationshipForm.relation_type,
      notes: relationshipForm.notes.trim() || null,
      created_by: session.user.id,
      status: directApproval ? 'approved' : 'pending',
      approved_by: directApproval ? session.user.id : null,
      approved_at: directApproval ? new Date().toISOString() : null,
    }).select('status').single()
    setBusy(false)
    if (error) return showMessage(friendlyError(error.message), 'error')

    setRelationshipForm({ source_person_id: '', relation_type: 'parent', target_person_id: '', notes: '' })
    showMessage(saved?.status === 'approved' ? 'تمت إضافة صلة القرابة واعتمادها مباشرة.' : 'أضفنا الصلة، وتراها أنت فقط حتى توافق الإدارة.', 'success')
    await loadPending()
  }

  async function requestAccountLink(item: Person) {
    if (!supabase || !session || !requireAccount()) return
    if (profile?.linked_person_id) return showMessage('حسابك مرتبط بشخص بالفعل.', 'info')
    if (ownLinkRequest?.status === 'pending') return showMessage('لديك طلب ربط قيد المراجعة.', 'info')

    setBusy(true)
    const { data, error } = await supabase
      .from('account_link_requests')
      .insert({ user_id: session.user.id, person_id: item.id, status: 'pending' })
      .select('id,person_id,status,note,created_at,people(id,full_name)')
      .single()
    setBusy(false)
    if (error) return showMessage(friendlyError(error.message), 'error')

    setOwnLinkRequest(data as AccountLinkRequest)
    showMessage('تم إرسال طلب ربط الحساب للمراجعة.', 'success')
  }

  async function moderate(record: PendingRecord, status: 'approved' | 'rejected') {
    if (!supabase || !session || !canModerate) return
    setBusy(true)

    let result = await supabase.rpc('review_pending_moderation_record', {
      p_table_name: record.table,
      p_record_id: record.id,
      p_status: status,
    })

    // Compatibility fallback for administrators until migration 017 is applied.
    if (result.error?.message.toLowerCase().includes('does not exist') && isAdmin) {
      result = record.table === 'account_link_requests'
        ? await supabase.rpc('review_account_link_request', { p_request_id: record.id, p_status: status })
        : await supabase
            .from(record.table)
            .update({ status, approved_by: session.user.id, approved_at: status === 'approved' ? new Date().toISOString() : null })
            .eq('id', record.id)
    }

    setBusy(false)
    if (result.error) return showMessage(friendlyError(result.error.message), 'error')
    showMessage(status === 'approved' ? 'تم اعتماد السجل.' : 'تم رفض السجل.', 'success')
    void supabase.functions.invoke('push-notifications', {
      body: { action: 'record-status', table: record.table, recordId: record.id, status },
    }).then(({ error }) => {
      if (error) console.warn('Push notification was not sent.', error)
    })
    await loadCommunityData()
    await loadProfile(session)
    await loadPending()
  }

  const userName = profile?.display_name || session?.user.user_metadata.full_name || session?.user.email?.split('@')[0] || 'عضو'

  return (
    <div className={`app-shell view-${view}`}>
      <header className="topbar">
        {view !== 'home' && (
          <div className="app-bar">
            <button className="app-bar-back" type="button" onClick={() => goBackCached('home')} aria-label="رجوع">
              <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
            </button>
            <strong>{viewTitles[view]}</strong>
          </div>
        )}
        <button className="brand" type="button" onClick={() => navigateFresh('home')}>
          <span className="brand-mark">ص</span>
          <span><strong>صلة القرابة</strong><small>سجل أهل البلد</small></span>
        </button>
        <nav className="desktop-nav">
          <button onClick={() => navigateFresh('home')} className={view === 'home' ? 'active' : ''}>الرئيسية</button>
          <button onClick={() => navigateFresh('news')} className={view === 'news' ? 'active' : ''}>الأخبار</button>
          <button onClick={() => navigateFresh('search', { directoryTerm: '', directoryTab: 'all' })} className={view === 'search' ? 'active' : ''}>البحث</button>
          <button onClick={() => navigateFresh('tree')} className={view === 'tree' ? 'active' : ''}>شجرة العائلة</button>
          <button onClick={() => requireAccount() && navigateFresh('add')} className={view === 'add' ? 'active' : ''}>إضافة</button>
          {canModerate && <button onClick={() => navigateFresh('admin')} className={view === 'admin' ? 'active' : ''}>الإدارة</button>}
        </nav>
        <div className="account-area">
          {sessionLoading ? <span className="loading-dot" /> : session ? (
            <>
              <button className="account-profile-button" type="button" onClick={() => navigateFresh('account')} aria-label="فتح حسابي">{userName.slice(0, 1)}</button>
              <button className="account-copy account-link" type="button" onClick={() => navigateFresh('account')}><strong>{userName}</strong><small>{roleLabels[profile?.role || 'member']}</small></button>

            </>
          ) : <button className="primary small" onClick={() => document.getElementById('auth-panel')?.scrollIntoView({ behavior: 'smooth' })}>دخول</button>}
        </div>
      </header>

      <nav className="mobile-bottom-nav" aria-label="التنقل الرئيسي">
        <button type="button" onClick={() => navigateFresh('home')} className={view === 'home' ? 'active' : ''}><span className="mobile-nav-icon"><HeritageIcon name="home" /></span><span>الرئيسية</span></button>
        <button type="button" onClick={() => navigateFresh('search', { directoryTerm: '', directoryTab: 'all' })} className={view === 'search' ? 'active' : ''}><span className="mobile-nav-icon"><HeritageIcon name="people" /></span><span>الأفراد</span></button>
        <button type="button" onClick={() => requireAccount() && navigateFresh('add')} className={view === 'add' ? 'active add-nav-action' : 'add-nav-action'}><span className="mobile-nav-icon"><HeritageIcon name="add" /></span><span>إضافة</span></button>
        <button type="button" onClick={() => navigateFresh('tree')} className={view === 'tree' ? 'active' : ''}><span className="mobile-nav-icon"><HeritageIcon name="tree" /></span><span>الشجرة</span></button>
        {canModerate ? <button type="button" onClick={() => navigateFresh('admin')} className={view === 'admin' ? 'active' : ''}><span className="mobile-nav-icon"><HeritageIcon name="sections" /></span><span>الإدارة</span></button> : <button type="button" onClick={() => { if (session) navigateFresh('account'); else { navigateFresh('home'); window.setTimeout(() => document.getElementById('auth-panel')?.scrollIntoView({ behavior: 'smooth' }), 60) } }} className={view === 'account' ? 'active' : ''}><span className="mobile-nav-icon"><HeritageIcon name="sections" /></span><span>{session ? 'حسابي' : 'دخول'}</span></button>}
      </nav>

      {message && <div className={`global-message ${messageTone}`} role="status"><span>{message}</span><button onClick={() => setMessage('')}>×</button></div>}

      <main>
        {!schemaReady && (
          <section className="setup-warning">
            <span className="setup-icon">!</span>
            <div>
              <h1>قاعدة البيانات لم تُجهّز بعد</h1>
              <p>الواجهة متصلة بمشروع Supabase، لكن جداول الأسر والأشخاص والمناسبات لم تُنشأ فيه. لذلك أوقفنا البيانات الوهمية بدل عرض معلومات غير حقيقية.</p>
              <code>supabase/SETUP.sql</code>
            </div>
          </section>
        )}

        {schemaReady && view === 'home' && (
          <>

            <section className="hero-panel home-search-hero" aria-label="البحث في دليل الأهالي">
              <div className="hero-copy">
                <p className="home-greeting"><strong>{session ? `أهلًا ${userName}` : 'أهلًا بك'}</strong><span>ابحث عن أهلك، وتابع أخبار البلد</span></p>
                <form className="search-bar home-search-bar" onSubmit={runSearch}>
                  <input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="ابحث باسم شخص أو أسرة" aria-label="ابحث باسم شخص أو أسرة" />
                  <button className="primary" type="submit">بحث</button>
                </form>
              </div>
              <NubianScene />
            </section>

            <section className="nasab-dashboard">
              <div className="app-services unified-home-stats" aria-label="اختصارات وإحصائيات المنصة">
                <button className="service-tile stat-service-tile" type="button" onClick={() => navigateFresh('search', { directoryTerm: '', directoryTab: 'families' })}><span className="service-icon">{platformStats?.approved_families ?? '—'}</span><span><strong>الأسر</strong><small>أسر البلد</small></span></button>
                <button className="service-tile stat-service-tile" type="button" onClick={() => navigateFresh('search', { directoryTerm: '', directoryTab: 'people' })}><span className="service-icon">{platformStats?.approved_people ?? '—'}</span><span><strong>الأفراد</strong><small>ملفات الأشخاص الموثقة</small></span></button>
                <button className="service-tile stat-service-tile" type="button" onClick={() => navigateFresh('news')}><span className="service-icon">{platformStats?.approved_events ?? '—'}</span><span><strong>المناسبات</strong><small>الأخبار والمناسبات المنشورة</small></span></button>
                <button className="service-tile" type="button" onClick={() => navigateFresh('tree')}><span className="service-icon">ش</span><span><strong>شجرة العائلة</strong><small>استكشف القرابة ومسارات النسب</small></span></button>
                {isAdmin && <button className="service-tile stat-service-tile" type="button" onClick={() => { setAdminTab('requests'); setView('admin') }}><span className="service-icon">{pending.length}</span><span><strong>بانتظار الاعتماد</strong><small>الطلبات التي تحتاج مراجعة</small></span></button>}
                <button className="service-tile" type="button" onClick={() => session ? setView('account') : document.getElementById('auth-panel')?.scrollIntoView({ behavior: 'smooth' })}><span className="service-icon">{session ? userName[0] : 'د'}</span><span><strong>{session ? 'حسابي' : 'الدخول'}</strong><small>{session ? 'الربط والملف الشخصي' : 'ساهم في توثيق العائلة'}</small></span></button>
              </div>

              <button className="family-welcome-card compact-family-welcome home-tree-card" type="button" onClick={() => navigateFresh('tree')}>
                <HeritageIcon name="tree" />
                <span><strong>شجرة النسب</strong><small>أجدادك وفروع عائلتك</small></span>
              </button>
            </section>

            <MyFamilyCard known={Boolean(profile?.linked_person_id) || ownLinkRequest?.status === 'pending'} />
            {profile?.is_primary_admin && <BackupReminder />}

            <section className="section-block gazette gazette-home" aria-label="أخبار البلد">
              <GazetteMasthead />
              <button className="gazette-add" type="button" onClick={() => requireAccount() && setQuickNewsOpen(true)}><HeritageIcon name="news" />عندك خبر؟ أضفه هنا</button>
              {approvedEvents.length ? <>
                {approvedEvents.slice(0, 1).map((item) => <NewsStory key={item.id} variant="lead" story={toStory(item)} />)}
                <div className="gazette-briefs">
                  {approvedEvents.slice(1, 5).map((item) => <NewsStory key={item.id} variant="brief" story={toStory(item)} />)}
                </div>
                <button className="gazette-more" type="button" onClick={() => navigateFresh('news')}>اقرأ كل الأخبار</button>
              </> : <div className="empty-state"><strong>لا توجد أخبار منشورة</strong><span>ستظهر الأخبار هنا بعد اعتمادها.</span></div>}
            </section>

            <div className="household-home-anchor" aria-label="أسر البلد" />


            <AreaNewsBand />
            <MemoriesBand />
            <DepartedBand />
            <ThanksBand />
          </>
        )}

        {schemaReady && (keptScreens.news || view === 'news') && (
          <div style={{ display: view === 'news' ? 'contents' : 'none' }}>
          <Suspense fallback={<div className="page-section"><LazyPanelFallback /></div>}>
            <NewsScreen
              key={`news-${screenEpochs.news}`}
              onBack={() => goBackCached('home')}
              onAdd={() => { if (requireAccount()) setQuickNewsOpen(true) }}
            />
          </Suspense>
          </div>
        )}

        {schemaReady && (keptScreens.search || view === 'search') && (
          <div style={{ display: view === 'search' ? 'contents' : 'none' }}>
          <Suspense fallback={<LazyPanelFallback />}>
            <DirectoryScreen
              key={`search-${screenEpochs.search}`}
              initialTerm={directoryLaunchTerm}
              initialTab={directoryInitialTab}
              onOpenPerson={(item) => void openPersonById(item.id)}
            />
          </Suspense>
          </div>
        )}

        {schemaReady && (keptScreens.tree || view === 'tree') && (
          <div style={{ display: view === 'tree' ? 'contents' : 'none' }}>
          <Suspense fallback={<LazyPanelFallback />}>
            <FamilyTreeScreen
              key={`tree-${screenEpochs.tree}`}
              initialPersonId={treeLaunchPersonId}
              onOpenPerson={(id) => void openPersonById(id)}
              onAddPerson={(id) => {
                if (!requireAccount()) return
                setPersonRelationForm({ relation_type: id ? 'child' : '', related_person_id: id || '', notes: '' })
                setAddMode('person')
                setView('add')
              }}
              onAddRelation={(id) => {
                if (!requireAccount()) return
                if (id) setRelationshipForm((current) => ({ ...current, source_person_id: id }))
                setAddMode('relationship')
                setView('add')
              }}
            />
          </Suspense>
          </div>
        )}

        {schemaReady && view === 'family' && selectedFamily && (
          <section className="page-section detail-page">
            <button className="back-button" type="button" onClick={() => goBackCached('search')}>→ العودة للدليل</button>
            <div className="detail-hero">
              <span className="detail-avatar family-avatar">{selectedFamily.name[0]}</span>
              <div><span className="eyebrow">ملف العائلة</span><h1>{selectedFamily.name}</h1><p>{selectedFamily.description || 'لا توجد نبذة مضافة لهذه العائلة حتى الآن.'}</p></div>
              <RecordEditButton entityType="families" recordId={selectedFamily.id} createdBy={selectedFamily.created_by} sessionUserId={session?.user.id} isAdmin={isAdmin} initialData={{ name: selectedFamily.name, origin_place: selectedFamily.origin_place, description: selectedFamily.description }} onSaved={loadCommunityData} />
            </div>
            <div className="detail-facts">
              <article><span>مكان الأصل</span><strong>{selectedFamily.origin_place || 'غير محدد'}</strong></article>
              <article><span>حالة السجل</span><strong>{selectedFamily.status === 'approved' ? 'معتمد' : 'بانتظار الاعتماد'}</strong></article>
            </div>
            <Suspense fallback={<LazyPanelFallback />}>
              <FamilyQuickAddPerson
                familyId={selectedFamily.id}
                familyName={selectedFamily.name}
                sessionUserId={session?.user.id}
                isAdmin={publishes}
                onOpenPerson={(id) => void openPersonById(id)}
                onChanged={async () => { setRelationshipRefresh((value) => value + 1); await loadCommunityData() }}
              />
            </Suspense>
            <Suspense fallback={<LazyPanelFallback />}><FamilyMembersPanel key={`${selectedFamily.id}-${relationshipRefresh}`} familyId={selectedFamily.id} people={approvedPeople} onOpenPerson={(id) => void openPersonById(id)} /></Suspense>
          </section>
        )}

        {schemaReady && view === 'person' && selectedPerson && (
          <section className="page-section detail-page">
            <button className="back-button" type="button" onClick={() => goBackCached('search')}>→ العودة للدليل</button>
            <div className={`detail-hero${selectedPerson.is_deceased ? ' is-deceased' : ''}`}>
              <Portrait className="detail-avatar" gender={selectedPerson.gender} name={selectedPerson.full_name} />
              <div><span className="eyebrow">ملف شخص</span><div className="person-title-line"><h1>{selectedPerson.full_name}</h1><PersonVerifiedBadge personId={selectedPerson.id} /></div>{selectedPerson.is_deceased && <span className="detail-mercy">{selectedPerson.gender === 'female' ? 'رحمها الله' : 'رحمه الله'}</span>}{selectedPerson.description && <p>{selectedPerson.description}</p>}</div>
              {!selectedPerson.partial && <RecordEditButton entityType="people" recordId={selectedPerson.id} createdBy={selectedPerson.created_by} sessionUserId={session?.user.id} isAdmin={isAdmin} publishes={publishes} initialData={{ full_name: selectedPerson.full_name, gender: selectedPerson.gender, birth_year: selectedPerson.birth_year, is_deceased: selectedPerson.is_deceased, death_date: selectedPerson.death_date, description: selectedPerson.description }} onSaved={loadCommunityData} />}
            </div>
            <PendingNotice type="people" id={selectedPerson.id} />
            {session && !profile?.linked_person_id && selectedPerson.status !== 'pending' && (
              <div className="link-account-card">
                <div><strong>هل هذا سجلك؟</strong><p>قدّم طلب ربط حسابك بهذا الشخص للوصول إلى ميزات الملف الشخصي لاحقًا.</p></div>
                <button className="primary" type="button" disabled={busy || ownLinkRequest?.status === 'pending'} onClick={() => void requestAccountLink(selectedPerson)}>{ownLinkRequest?.status === 'pending' ? 'الطلب قيد المراجعة' : 'هذا أنا — ربط الحساب'}</button>
              </div>
            )}
            <div className="person-tabs" role="tablist" aria-label="أقسام الملف">
              {([['family', 'العائلة'], ['lineage', 'النسب'], ['news', 'الأخبار']] as const).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={personTab === id} className={personTab === id ? 'active' : ''} onClick={() => setPersonTab(id)}>{label}</button>
              ))}
            </div>

            {personTab === 'family' && <div className="person-tab-panel" role="tabpanel">
              <div className={`detail-facts${selectedPerson.partial ? ' is-waiting' : ''}`}>
                <article><span>العائلة الأساسية</span><strong>{familyName(selectedPerson.families) || 'غير محددة'}</strong></article>
                <article><span>سنة الميلاد</span><strong>{selectedPerson.birth_year || 'غير محددة'}</strong></article>
                <article className={selectedPerson.is_deceased ? 'deceased-fact' : 'alive-fact'}><span>الحالة</span><strong>{selectedPerson.is_deceased ? (selectedPerson.gender === 'female' ? 'متوفاة' : 'متوفى') : 'على قيد الحياة'}</strong>{selectedPerson.is_deceased && selectedPerson.death_date && <small>{formatDate(selectedPerson.death_date)}</small>}</article>
              </div>
              <PersonArea key={`area-${selectedPerson.id}-${relationshipRefresh}`} personId={selectedPerson.id} personName={selectedPerson.full_name} sessionUserId={session?.user.id} />
              <Suspense fallback={<LazyPanelFallback />}>
                <PersonFamilyOverview
                  key={`${selectedPerson.id}-${relationshipRefresh}`}
                  personId={selectedPerson.id}
                  personName={selectedPerson.full_name}
                  personGender={selectedPerson.gender}
                  primaryFamilyId={selectedPerson.family_id}
                  sessionUserId={session?.user.id}
                  isAdmin={publishes}
                  onOpenPerson={(id) => void openPersonById(id)}
                  onChanged={() => setRelationshipRefresh((value) => value + 1)}
                />
              </Suspense>
            </div>}

            {personTab === 'lineage' && <div className="person-tab-panel" role="tabpanel">
              <Suspense fallback={<LazyPanelFallback />}>
                <KinshipNetwork
                  key={`${selectedPerson.id}-${relationshipRefresh}`}
                  personId={selectedPerson.id}
                  personName={selectedPerson.full_name}
                  personGender={selectedPerson.gender}
                  onOpenPerson={(id) => void openPersonById(id)}
                  onAddRelation={() => {
                    if (!requireAccount()) return
                    setRelationshipForm((current) => ({ ...current, source_person_id: selectedPerson.id }))
                    setAddMode('relationship')
                    setView('add')
                  }}
                  />
              </Suspense>
              <Suspense fallback={<LazyPanelFallback />}><LineageSummaryCard personId={selectedPerson.id} personName={selectedPerson.full_name} onOpenPerson={(id) => void openPersonById(id)} /></Suspense>
              <PersonFamilyMemberships personId={selectedPerson.id} recordCreatedBy={selectedPerson.created_by} sessionUserId={session?.user.id} isAdmin={isAdmin} isLinkedPerson={profile?.linked_person_id === selectedPerson.id} onChanged={async () => { await loadCommunityData(); await openPersonById(selectedPerson.id) }} />
            </div>}

            {personTab === 'news' && <div className="person-tab-panel" role="tabpanel">
              <PersonEvents personId={selectedPerson.id} onOpenNews={() => navigateFresh('news')} />
            </div>}

            <ReportButton kind="person" id={selectedPerson.id} title={selectedPerson.full_name} />

            {isAdmin && !selectedPerson.partial && <details className="person-admin-tools">
              <summary><strong>أدوات المدير</strong><small>المُضيف، التعديل المتقدم، الحذف</small></summary>
              <div className="admin-attribution-slot" />
              <div className="relationship-sync-card">
                <div className="relationship-sync-copy"><span className="relationship-sync-icon" aria-hidden="true">↻</span><div><strong>تحديث صلات القرابة</strong><small>استخدمه إذا ظهرت قرابة ناقصة أو مكررة في هذا الملف.</small></div></div>
                <button className="secondary relationship-sync-button" type="button" disabled={relationshipSyncBusy} onClick={() => void resyncSelectedPersonRelationships()}>{relationshipSyncBusy ? 'جارٍ التحديث…' : 'تحديث الصلات'}</button>
              </div>
              <Suspense fallback={<LazyPanelFallback />}><DirectRelationshipManager key={`${selectedPerson.id}-${relationshipRefresh}`} personId={selectedPerson.id} sessionUserId={session?.user.id} isAdmin={isAdmin} onOpenPerson={(id) => void openPersonById(id)} onChanged={() => setRelationshipRefresh((value) => value + 1)} /></Suspense>
              <div className="person-danger-slot" />
            </details>}
          </section>
        )}

        {schemaReady && view === 'account' && session && (
          <section className="page-section narrow account-page">
            <button className="back-button" type="button" onClick={() => navigateFresh('home')}>→ العودة للرئيسية</button>
            <div className="detail-hero account-hero"><span className="detail-avatar">{userName[0]}</span><div><span className="eyebrow">حسابي</span><h1>{userName}</h1><p>{session.user.email}</p></div></div>
            {profile?.linked_person_id ? <MyPerson personId={profile.linked_person_id} sessionUserId={session.user.id} isAdmin={isAdmin} publishes={publishes} onOpenPerson={() => void openPersonById(profile.linked_person_id!)} onSaved={loadCommunityData} /> : <div className="account-status-card">
              <span className={`status ${ownLinkRequest?.status === 'pending' ? 'pending' : ''}`}>{ownLinkRequest?.status === 'pending' ? 'قيد المراجعة' : 'غير مرتبط'}</span>
              <h2>{ownLinkRequest?.status === 'pending' ? 'طلب الربط قيد المراجعة' : 'اربط حسابك بسجلك داخل الدليل'}</h2>
              <p>{ownLinkRequest?.status === 'pending' ? `السجل المطلوب: ${personName(ownLinkRequest.people)}` : 'ابحث عن اسمك في الدليل وافتح ملف الشخص ثم اضغط «هذا أنا».'}</p>
              {ownLinkRequest?.status !== 'pending' && <button className="primary" type="button" onClick={() => navigateFresh('search', { directoryTerm: '', directoryTab: 'people' })}>البحث عن سجلي</button>}
            </div>}
            <AppearanceSetting />
            <div className="account-logout-card"><div><strong>تسجيل الخروج</strong><small>إنهاء الجلسة الحالية على هذا الجهاز.</small></div><button type="button" disabled={busy} onClick={() => void signOut()}>{busy ? 'جارٍ الخروج…' : 'تسجيل الخروج'}</button></div>
            <Suspense fallback={<LazyPanelFallback />}>
              <MySubmissionActivity
                active={view === 'account'}
                role={profile?.role || 'member'}
                onOpenPerson={(id) => void openPersonById(id)}
                onOpenFamily={(id) => void openFamilyById(id)}
              />
            </Suspense>
            <Suspense fallback={null}><DeleteAccount userId={session.user.id} primaryAdmin={Boolean(profile?.is_primary_admin)} /></Suspense>
          </section>
        )}

        {schemaReady && view === 'add' && session && (
          <section className="page-section narrow">
            <div className="page-heading"><span className="eyebrow">مساهمة جديدة</span><h1>أضف معلومة للمنصة</h1><p>{isAdmin ? 'أنت مدير؛ ستُنشر إضافاتك مباشرة دون انتظار اعتماد إضافي.' : publishes ? 'تُنشر إضافاتك مباشرة. العائلة الجديدة، والصلة بين شخصين لم تضفهما، تراجعهما الإدارة.' : 'تُحفظ الإضافة بحالة «بانتظار الاعتماد» ولا تظهر للعامة مباشرة.'}</p></div>
            <div className="segmented-control">
              <button className={addMode === 'family' ? 'active' : ''} onClick={() => setAddMode('family')}>عائلة</button>
              <button className={addMode === 'person' ? 'active' : ''} onClick={() => setAddMode('person')}>شخص</button>
              <button className={addMode === 'event' ? 'active' : ''} onClick={() => setAddMode('event')}>مناسبة</button>
              <button className={addMode === 'relationship' ? 'active' : ''} onClick={() => setAddMode('relationship')}>صلة قرابة</button>
            </div>

            {addMode === 'family' && <form className="data-form" onSubmit={submitFamily}><label><span>اسم العائلة *</span><input value={familyForm.name} onChange={(e) => setFamilyForm({ ...familyForm, name: e.target.value })} required /></label><label><span>مكان الأصل</span><input value={familyForm.origin_place} onChange={(e) => setFamilyForm({ ...familyForm, origin_place: e.target.value })} /></label><label className="full"><span>نبذة عن العائلة</span><textarea value={familyForm.description} onChange={(e) => setFamilyForm({ ...familyForm, description: e.target.value })} rows={5} /></label><button className="primary full" disabled={busy}>{isAdmin ? 'إضافة واعتماد' : 'إرسال للمراجعة'}</button></form>}

            {addMode === 'person' && <form className="data-form person-create-form" onSubmit={submitPerson}>
              <label className="full"><span>الاسم الكامل *</span><input value={personForm.full_name} onChange={(e) => setPersonForm({ ...personForm, full_name: e.target.value })} autoComplete="off" enterKeyHint="next" required /></label>
              <Suspense fallback={<div className="duplicate-person-hint"><span>⌕</span><p>يتم تجهيز فحص الأسماء المشابهة…</p></div>}>
                <DuplicatePersonCheck name={personForm.full_name} onOpenPerson={(id) => void openPersonById(id)} />
              </Suspense>
              <div className="person-relation-card full">
                <div className="person-relation-heading">
                  <div><strong>صلة القرابة مع شخص موجود</strong><small>اختياري — يمكنك إضافة الشخص وحده أو الشخص والصلة في نفس الطلب.</small></div>
                  <span>{personRelationForm.relation_type ? 'مفعّلة' : 'اختيارية'}</span>
                </div>
                <label className="full"><span>نوع العلاقة</span><select value={personRelationForm.relation_type} onChange={(e) => setPersonRelationForm((current) => ({ ...current, relation_type: e.target.value }))}><option value="">بدون صلة الآن</option>{Object.entries(relationshipLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                {personRelationForm.relation_type && <PeoplePicker label={personRelationForm.relation_type === 'child' ? 'الأب الذي يُنسب إليه الشخص الجديد' : 'الشخص المرتبط'} value={personRelationForm.related_person_id} onChange={(selectedId) => setPersonRelationForm((current) => ({ ...current, related_person_id: selectedId }))} required />}
                {personRelationForm.relation_type === 'child' && <div className="paternal-inheritance-note full"><strong>توريث عوائل جهة الأب تلقائيًا</strong><span>سيأخذ الابن أو الابنة العائلة الأساسية للأب إذا لم تحدد عائلة يدويًا، وتُضاف بقية عوائل الأب إليه كعلاقات عائلية من جهة الأب.</span></div>}
                {personRelationForm.relation_type && <label className="full"><span>ملاحظة عن صلة القرابة</span><textarea value={personRelationForm.notes} onChange={(e) => setPersonRelationForm((current) => ({ ...current, notes: e.target.value }))} rows={3} /></label>}
              </div>
              <Suspense fallback={<div className="picker-skeleton">جارٍ تجهيز بحث العائلات…</div>}>
                <FamilyPicker
                  label={personRelationForm.relation_type === 'child' ? 'العائلة الأساسية (اختياري — تُؤخذ من الأب عند تركها فارغة)' : 'العائلة'}
                  value={personForm.family_id}
                  onChange={(familyId) => setPersonForm((current) => ({ ...current, family_id: familyId }))}
                  emptyLabel={personRelationForm.relation_type === 'child' ? 'استخدام عائلة الأب تلقائيًا' : 'بدون عائلة محددة'}
                />
              </Suspense>
              <label><span>الجنس</span><select value={personForm.gender} onChange={(e) => setPersonForm({ ...personForm, gender: e.target.value })}><option value="">غير محدد</option><option value="male">ذكر</option><option value="female">أنثى</option></select></label>
              <label><span>سنة الميلاد</span><input type="number" min="1800" max="2100" value={personForm.birth_year} onChange={(e) => setPersonForm({ ...personForm, birth_year: e.target.value })} /></label>
              <div className={`life-status-card full ${personForm.is_deceased ? 'deceased' : 'alive'}`}><div className="life-status-copy"><span className="life-status-icon">{personForm.is_deceased ? '✦' : '●'}</span><div><strong>{personForm.is_deceased ? 'متوفى' : 'على قيد الحياة'}</strong><small>{personForm.is_deceased ? 'تاريخ الوفاة اختياري ويمكن استكماله لاحقًا' : 'فعّل الخيار فقط إذا كان الشخص متوفى'}</small></div></div><label className="life-status-switch"><input type="checkbox" checked={personForm.is_deceased} onChange={(e) => setPersonForm({ ...personForm, is_deceased: e.target.checked, death_date: e.target.checked ? personForm.death_date : '' })} /><span /></label></div>
              {personForm.is_deceased && <label className="full death-date-field"><span>تاريخ الوفاة <small>اختياري</small></span><input type="date" value={personForm.death_date} onChange={(e) => setPersonForm({ ...personForm, death_date: e.target.value })} /></label>}
              <label className="full"><span>وصف أو نبذة</span><textarea value={personForm.description} onChange={(e) => setPersonForm({ ...personForm, description: e.target.value })} rows={4} /></label>
              <button className="primary full" disabled={busy}>{busy ? 'جارٍ الحفظ…' : personRelationForm.relation_type ? (publishes ? 'إضافة الشخص والصلة واعتمادهما' : 'إرسال الشخص والصلة للمراجعة') : (isAdmin ? 'إضافة واعتماد' : 'إرسال للمراجعة')}</button>
            </form>}

            {addMode === 'event' && <form className="data-form" onSubmit={submitEvent}>
              <label><span>نوع المناسبة *</span><select value={eventForm.event_type} onChange={(e) => { setEventForm({ ...eventForm, event_type: e.target.value }); setEventPeopleForm({ primary_person_id: '', secondary_person_id: '' }) }}>{Object.entries(eventLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <label><span>عنوان المناسبة *</span><input value={eventForm.title} onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })} required /></label>
              <Suspense fallback={<div className="picker-skeleton">جارٍ تجهيز بحث العائلات…</div>}><FamilyPicker label="العائلة المرتبطة" value={eventForm.family_id} onChange={(familyId) => setEventForm((current) => ({ ...current, family_id: familyId }))} emptyLabel="مناسبة عامة" /></Suspense>
              <label><span>التاريخ</span><input type="date" value={eventForm.event_date} onChange={(e) => setEventForm({ ...eventForm, event_date: e.target.value })} /></label>
              <EventPeopleFields eventType={eventForm.event_type} primaryPersonId={eventPeopleForm.primary_person_id} secondaryPersonId={eventPeopleForm.secondary_person_id} onPrimaryChange={(id) => setEventPeopleForm((current) => ({ ...current, primary_person_id: id }))} onSecondaryChange={(id) => setEventPeopleForm((current) => ({ ...current, secondary_person_id: id }))} />
              <label className="full"><span>المكان</span><input value={eventForm.location_name} onChange={(e) => setEventForm({ ...eventForm, location_name: e.target.value })} /></label>
              <label className="full"><span>التفاصيل</span><textarea value={eventForm.description} onChange={(e) => setEventForm({ ...eventForm, description: e.target.value })} rows={4} /></label>
              <button className="primary full" disabled={busy}>{publishes ? 'إضافة واعتماد' : 'إرسال للمراجعة'}</button>
            </form>}


            {addMode === 'relationship' && <form className="data-form" onSubmit={submitRelationship}><PeoplePicker label="الشخص الأول" value={relationshipForm.source_person_id} onChange={(selectedId) => setRelationshipForm({ ...relationshipForm, source_person_id: selectedId })} excludeId={relationshipForm.target_person_id || undefined} required /><label><span>صلته بالشخص الثاني *</span><select value={relationshipForm.relation_type} onChange={(e) => setRelationshipForm({ ...relationshipForm, relation_type: e.target.value })}>{Object.entries(relationshipLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><PeoplePicker label="الشخص الثاني" value={relationshipForm.target_person_id} onChange={(selectedId) => setRelationshipForm({ ...relationshipForm, target_person_id: selectedId })} excludeId={relationshipForm.source_person_id || undefined} required /><label className="full"><span>ملاحظة أو مصدر المعلومة</span><textarea value={relationshipForm.notes} onChange={(e) => setRelationshipForm({ ...relationshipForm, notes: e.target.value })} rows={4} /></label><button className="primary full" disabled={busy}>{isAdmin ? 'إضافة واعتماد صلة القرابة' : 'إرسال صلة القرابة للمراجعة'}</button></form>}
          </section>
        )}

        {schemaReady && view === 'admin' && canModerate && (
          <section className="page-section admin-console">
            <div className="admin-console-hero">
              <div><span className="eyebrow">لوحة الإدارة</span><h1>إدارة المحتوى والمستخدمين</h1><p>راجع الطلبات الجديدة وأدر الأعضاء.</p></div>
              <span className="admin-console-count"><b>{pending.length}</b><small>طلب جديد</small></span>
            </div>

            <div className="admin-console-tabs" role="tablist" aria-label="أقسام لوحة الإدارة">
              <button type="button" role="tab" aria-selected={adminTab === 'requests'} className={adminTab === 'requests' ? 'active' : ''} onClick={() => setAdminTab('requests')}>الطلبات <span>{pending.length}</span></button>
              <button type="button" role="tab" aria-selected={adminTab === 'edits'} className={adminTab === 'edits' ? 'active' : ''} onClick={() => setAdminTab('edits')}>التعديلات والانتماءات</button>
              {profile?.is_primary_admin && <button type="button" role="tab" aria-selected={adminTab === 'activity'} className={adminTab === 'activity' ? 'active' : ''} onClick={() => setAdminTab('activity')}>النشاط والإحصائيات</button>}
              {profile?.is_primary_admin && <button type="button" role="tab" aria-selected={adminTab === 'visits'} className={adminTab === 'visits' ? 'active' : ''} onClick={() => setAdminTab('visits')}>الزوار</button>}
              {profile?.is_primary_admin && <button type="button" role="tab" aria-selected={adminTab === 'users'} className={adminTab === 'users' ? 'active' : ''} onClick={() => setAdminTab('users')}>المستخدمون</button>}
            </div>

            {profile?.is_primary_admin && <BackupReminder />}

            <div className="admin-console-panel">
              {adminTab === 'requests' && (
                <>
                  {pending.length ? <div className="review-list">{pending.map((record) => <article className="review-row moderation-rich-row" key={`${record.table}-${record.id}`}>
                    <div><span className="status pending">معلق</span><h3>{record.title}</h3><p>{record.subtitle} · {formatDate(record.created_at)}</p></div>
                    <ModerationRequestDetails requestType={record.table} requestId={record.id} />
                    <div className="review-actions"><button className="approve" onClick={() => moderate(record, 'approved')} disabled={busy}>اعتماد</button><button className="reject" onClick={() => moderate(record, 'rejected')} disabled={busy}>رفض</button></div>
                  </article>)}</div> : <div className="empty-state"><strong>لا توجد طلبات معلقة</strong><span>جميع الطلبات الأساسية تمت مراجعتها.</span></div>}
                  {pendingHasMore && <button className="admin-load-more" type="button" disabled={pendingLoadingMore} onClick={() => void loadPending(pending.length, true)}>{pendingLoadingMore ? 'جارٍ تحميل المزيد…' : 'عرض المزيد من الطلبات'}</button>}
                </>
              )}
              {adminTab === 'edits' && <>
                {isAdmin && <Suspense fallback={<LazyPanelFallback />}><ContentReports onOpenPerson={(id) => void openPersonById(id)} /><PhotoRequests /></Suspense>}
                <Suspense fallback={<LazyPanelFallback />}><Phase3AdminQueue active={adminTab === 'edits' && canModerate} isAdmin={isAdmin} onOpenPerson={(id) => void openPersonById(id)} onChanged={loadCommunityData} /></Suspense>
                {isAdmin && <Suspense fallback={<LazyPanelFallback />}><RelationshipChangeQueue active={adminTab === 'edits'} onChanged={() => { setRelationshipRefresh((value) => value + 1); void loadCommunityData() }} /></Suspense>}
              </>}
              {adminTab === 'activity' && profile?.is_primary_admin && <Suspense fallback={<LazyPanelFallback />}><AdminContributorStats active={adminTab === 'activity'} /></Suspense>}
              {adminTab === 'visits' && profile?.is_primary_admin && <Suspense fallback={<LazyPanelFallback />}><AdminVisits active={adminTab === 'visits'} /></Suspense>}
              {adminTab === 'users' && profile?.is_primary_admin && <Suspense fallback={<LazyPanelFallback />}><AdminUserRoles active={adminTab === 'users'} currentUserId={session?.user.id} /></Suspense>}
            </div>
          </section>
        )}

        {!session && view === 'home' && (
          <section className="auth-section" id="auth-panel">
            <div className="auth-intro"><span className="eyebrow">حساب المنصة</span><h2>سجّل وساهم في توثيق أهل البلد</h2><p>الزوار يستطيعون البحث والعرض، والتسجيل مطلوب فقط للإضافة والمتابعة.</p></div>
            <div className="auth-card">
              <div className="auth-tabs"><button className={authMode === 'signin' ? 'active' : ''} onClick={() => setAuthMode('signin')}>دخول</button><button className={authMode === 'signup' ? 'active' : ''} onClick={() => setAuthMode('signup')}>حساب جديد</button></div>
              <form onSubmit={handleAuth} className="auth-form">
                {authMode === 'signup' && <label><span>الاسم الكامل</span><input value={fullName} onChange={(e) => setFullName(e.target.value)} /></label>}
                {authMode !== 'recovery' && <label><span>البريد الإلكتروني</span><input type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>}
                {authMode !== 'forgot' && <label><span>{authMode === 'recovery' ? 'كلمة المرور الجديدة' : 'كلمة المرور'}</span><input type="password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>}
                {(authMode === 'signup' || authMode === 'recovery') && <label><span>تأكيد كلمة المرور</span><input type="password" dir="ltr" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required /></label>}
                <button className="primary" disabled={busy}>{authMode === 'signup' ? 'إنشاء الحساب' : authMode === 'forgot' ? 'إرسال رابط الاستعادة' : authMode === 'recovery' ? 'حفظ كلمة المرور' : 'تسجيل الدخول'}</button>
              </form>
              <p className="auth-terms">بدخولك أو إنشاء حسابك توافق على <a href={`${import.meta.env.BASE_URL}legal/terms.html`}>شروط الاستخدام</a> و<a href={`${import.meta.env.BASE_URL}legal/privacy.html`}>سياسة الخصوصية</a>.</p>
              <div className="auth-links">{authMode === 'signin' && <button onClick={() => setAuthMode('forgot')}>نسيت كلمة المرور؟</button>}{(authMode === 'forgot' || authMode === 'recovery') && <button onClick={() => setAuthMode('signin')}>العودة إلى الدخول</button>}</div>
              {authMode !== 'forgot' && authMode !== 'recovery' && <><div className="divider"><span>أو</span></div><button className="google-button" onClick={signInWithGoogle} disabled={busy}><GoogleIcon />المتابعة باستخدام Google</button></>}
            </div>
          </section>
        )}
      </main>

      {quickNewsOpen && session && <Suspense fallback={null}><QuickNews isAdmin={publishes} onClose={() => setQuickNewsOpen(false)} onSaved={() => { void loadCommunityData(); if (publishes) setScreenEpochs((current) => ({ ...current, news: current.news + 1 })) }} onFullForm={() => { setQuickNewsOpen(false); window.dispatchEvent(new CustomEvent(ADD_EVENT, { detail: 'event' })) }} /></Suspense>}

      <footer><strong>صلة القرابة</strong><span>بيانات موثقة، خصوصية واضحة، ومراجعة إدارية قبل النشر.</span></footer>
    </div>
  )
}

export default App
