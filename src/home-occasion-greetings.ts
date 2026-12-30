import { supabase } from './lib/supabase'
import { openStory } from './lib/comments'
import { eventIcon, heritageSvg } from './lib/heritage'

type OccasionGreeting = {
  event_id: string
  event_type: 'birth' | 'wedding'
  title: string
  event_date: string
  day_offset: number
  anniversary_years: number
  person_names: string[] | null
  family_name: string | null
}

const HOST_CLASS = 'home-occasion-greetings-host'
let greetings: OccasionGreeting[] | null = null
let loading: Promise<void> | null = null
let scheduled = false
let loadedDateKey = ''

function riyadhDateKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function relativeLabel(offset: number) {
  if (offset === 0) return 'اليوم'
  if (offset === 1) return 'غدًا'
  return 'بالأمس'
}

function subject(row: OccasionGreeting) {
  const names = (row.person_names ?? []).filter(Boolean)
  if (names.length >= 2) return `${names[0]} و${names[1]}`
  if (names.length === 1) return names[0]
  return row.title || (row.event_type === 'wedding' ? 'أصحاب المناسبة' : 'صاحب المناسبة')
}

/** What the occasion is, and one short line of greeting. */
function greetingText(row: OccasionGreeting): { what: string; wish: string } {
  const early = row.day_offset === 1
  if (row.event_type === 'birth') return { what: `عيد ميلاد ${subject(row)}`, wish: early ? 'كل عام وأنتم بخير مقدمًا' : 'كل عام وأنتم بخير' }
  const wedding = row.anniversary_years <= 0
  return { what: `${wedding ? 'زواج' : 'ذكرى زواج'} ${subject(row)}`, wish: wedding ? (early ? 'ألف مبروك مقدمًا' : 'بارك الله لهما وجمع بينهما في خير') : 'أدام الله بينهما المودة' }
}

const SHOWN = 3

function createRow(row: OccasionGreeting) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'occasion-row'
  const icon = document.createElement('span')
  icon.className = 'occasion-icon'
  icon.setAttribute('aria-hidden', 'true')
  icon.innerHTML = heritageSvg(eventIcon(row.event_type))
  const words = document.createElement('span')
  words.className = 'occasion-words'
  const text = greetingText(row)
  const when = document.createElement('b')
  when.textContent = relativeLabel(row.day_offset)
  const what = document.createElement('strong')
  what.textContent = text.what
  const wish = document.createElement('small')
  wish.textContent = text.wish
  words.append(when, what, wish)
  button.append(icon, words)
  button.addEventListener('click', () => openStory(row.event_id))
  return button
}

function renderHost(host: HTMLElement, rows: OccasionGreeting[]) {
  const section = document.createElement('section')
  section.className = 'occasions'
  section.setAttribute('aria-label', 'مناسبات قريبة')
  section.append(...rows.slice(0, SHOWN).map(createRow))
  const rest = rows.slice(SHOWN)
  if (rest.length) {
    const more = document.createElement('button')
    more.type = 'button'
    more.className = 'occasions-more'
    more.textContent = `كل المناسبات القريبة (${rows.length})`
    more.addEventListener('click', () => more.replaceWith(...rest.map(createRow)))
    section.append(more)
  }
  host.replaceChildren(section)
}

function ensureHost() {
  scheduled = false
  const dashboard = document.querySelector<HTMLElement>('.nasab-dashboard')
  if (!dashboard) return

  const existing = dashboard.querySelector<HTMLElement>(`:scope > .${HOST_CLASS}`)
  if (!greetings?.length) {
    existing?.remove()
    return
  }

  const host = existing ?? document.createElement('div')
  if (!existing) {
    host.className = HOST_CLASS
    const welcome = dashboard.querySelector<HTMLElement>('.compact-family-welcome')
    if (welcome) dashboard.insertBefore(host, welcome)
    else dashboard.append(host)
  }

  const signature = greetings.map((row) => `${row.event_id}:${row.day_offset}`).join('|')
  if (host.dataset.signature === signature) return
  host.dataset.signature = signature
  renderHost(host, greetings)
}

function scheduleEnsure() {
  if (scheduled) return
  scheduled = true
  window.requestAnimationFrame(ensureHost)
}

async function loadGreetings(force = false) {
  const dateKey = riyadhDateKey()
  if (!force && greetings !== null && loadedDateKey === dateKey) {
    scheduleEnsure()
    return
  }
  if (loading) return loading

  loading = (async () => {
    if (!supabase) {
      greetings = []
      loadedDateKey = dateKey
      return
    }

    const { data, error } = await supabase.rpc('get_home_occasion_greetings')
    if (error) {
      console.warn('Unable to load home occasion greetings.', error.message)
      greetings = []
    } else {
      greetings = (data ?? []) as OccasionGreeting[]
    }
    loadedDateKey = dateKey
    scheduleEnsure()
  })().finally(() => {
    loading = null
  })

  return loading
}

if (typeof document !== 'undefined') {
  void loadGreetings()

  const observer = new MutationObserver(scheduleEnsure)
  observer.observe(document.documentElement, { childList: true, subtree: true })

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void loadGreetings()
  })

  window.setInterval(() => {
    if (riYadhDateChanged()) void loadGreetings(true)
  }, 30 * 60 * 1000)
}

function riYadhDateChanged() {
  return Boolean(loadedDateKey && loadedDateKey !== riyadhDateKey())
}
