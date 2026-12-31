import { supabase } from './supabase'

const KEY = 'sila_visitor_key'

export function visitorKey(): string {
  const created = window.crypto.randomUUID()
  try {
    const existing = window.localStorage.getItem(KEY)
    if (existing) return existing
    window.localStorage.setItem(KEY, created)
  } catch { /* storage can be disabled */ }
  return created
}

const installed = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

const SITES: [RegExp, string][] = [
  [/whatsapp|wa\.me/, 'whatsapp'], [/facebook|fb\.me|messenger/, 'facebook'], [/instagram/, 'instagram'], [/^(https?:\/\/)?(t\.co|x\.com|(www\.|mobile\.)?twitter\.com)/, 'x'],
  [/telegram|t\.me/, 'telegram'], [/youtube|youtu\.be/, 'youtube'], [/tiktok/, 'tiktok'], [/google/, 'google'],
]

/** Android names the Google Play app as the referrer when the app opens the site. */
const PLAY_APP = /^android-app:\/\/com\.aymanamin\.family(\/|$)/

/** Where this visit came from. Read once at start-up, before the app rewrites the address. */
function readSource(): string {
  const url = new URL(window.location.href)
  const mark = url.searchParams.get('from')
  const facebook = url.searchParams.has('fbclid')
  if (mark || facebook) {
    url.searchParams.delete('from')
    url.searchParams.delete('fbclid')
    window.history.replaceState(window.history.state, '', url.toString())
  }
  const agent = navigator.userAgent
  const referrer = document.referrer.toLowerCase()
  if (PLAY_APP.test(referrer)) return 'play'
  const outside = referrer && !referrer.startsWith(window.location.origin) ? referrer : ''
  const site = SITES.find(([pattern]) => pattern.test(outside))?.[1]
  if (site && site !== 'google') return site
  if (/Instagram/.test(agent)) return 'instagram'
  if (facebook || /FBAN|FBAV/.test(agent)) return 'facebook'
  if (mark === 'share') return 'share'
  // Returning from the Google sign-in page is not a visit from Google search.
  if (site === 'google') return /accounts\.google/.test(outside) ? 'direct' : 'google'
  return outside && !/supabase\.co/.test(outside) ? 'other' : 'direct'
}

const source = typeof window === 'undefined' ? 'direct' : readSource()

function readDevice() {
  const agent = navigator.userAgent
  const iPad = /iPad/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)
  const os = /Android/.test(agent) ? 'android' : iPad || /iPhone|iPod/.test(agent) ? 'ios' : /Windows/.test(agent) ? 'windows' : /Macintosh/.test(agent) ? 'mac' : /Linux|CrOS/.test(agent) ? 'linux' : 'other'
  const device = iPad || (os === 'android' && !/Mobile/.test(agent)) ? 'tablet' : os === 'android' || os === 'ios' ? 'mobile' : 'desktop'
  const browser = /FBAN|FBAV|Instagram|; wv\)/.test(agent) ? 'inapp' : /SamsungBrowser/.test(agent) ? 'samsung' : /Edg/.test(agent) ? 'edge' : /OPR|Opera/.test(agent) ? 'opera' : /Firefox|FxiOS/.test(agent) ? 'firefox' : /Chrome|CriOS/.test(agent) ? 'chrome' : /Safari/.test(agent) ? 'safari' : 'other'
  return { os, device, browser }
}

const ZONES: Record<string, string> = {
  'Africa/Khartoum': 'SD', 'Africa/Juba': 'SS', 'Africa/Cairo': 'EG', 'Africa/Tripoli': 'LY', 'Asia/Riyadh': 'SA', 'Asia/Dubai': 'AE', 'Asia/Qatar': 'QA', 'Asia/Kuwait': 'KW', 'Asia/Bahrain': 'BH', 'Asia/Muscat': 'OM',
  'Asia/Amman': 'JO', 'Asia/Beirut': 'LB', 'Europe/Istanbul': 'TR', 'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Paris': 'FR', 'Europe/Berlin': 'DE', 'Europe/Amsterdam': 'NL', 'Europe/Oslo': 'NO', 'Europe/Stockholm': 'SE',
  'Africa/Kampala': 'UG', 'Africa/Nairobi': 'KE', 'Africa/Addis_Ababa': 'ET', 'Africa/Ndjamena': 'TD', 'Asia/Kuala_Lumpur': 'MY', 'America/New_York': 'US', 'America/Chicago': 'US', 'America/Los_Angeles': 'US', 'America/Toronto': 'CA', 'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU',
}

/** Counts this opening. Sends broad facts only: no address, no location, no browser fingerprint. */
export async function recordVisit() {
  if (!supabase || navigator.webdriver || /bot|crawl|spider|preview|lighthouse/i.test(navigator.userAgent)) return
  const key = visitorKey()
  const { device, os, browser } = readDevice()
  let zone = ''
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone } catch { /* very old browser */ }
  const { error } = await supabase.rpc('record_site_visit_v2', {
    p_visitor_key: key, p_device: device, p_os: os, p_browser: browser, p_source: source, p_installed: installed(), p_zone_country: ZONES[zone] ?? null,
  })
  // The database may not have the newer function yet.
  if (error) await supabase.rpc('record_site_visit', { p_visitor_key: key })
}
