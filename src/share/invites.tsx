import { Daluka, Man, Woman } from '../components/EventScene'
import { gazetteDates } from '../components/GazetteMasthead'
import { House, Palm } from '../components/NubianScene'
import { eventBlessing } from '../lib/eventTypes'
import { loadMemoryPhoto } from '../lib/memories'
import { supabase } from '../lib/supabase'
import { prayers, type EventShare } from './cards'
import { emblem, gateArt, matArt, mourningArt, nightArt, TONES, type Tone } from './heritageArt'
import { archPath, cover, loadImage, markupOf, Sheet, WIDTH } from './sheet'

type Look = { ink: string; quiet: string; strong: string; line: string; width: number }
const C = WIDTH / 2
const kickers: Record<string, string> = { wedding: 'أفراح البلد', birth: 'بشرى مولود', naming: 'سماية', graduation: 'فرحة نجاح', general: 'مناسبة عائلية', other: 'مناسبة' }

/** Noon, so that no time zone moves the day. */
const dayOf = (value?: string | null) => value ? new Date(`${value.slice(0, 10)}T12:00:00`) : null

/** Man first, then woman, when a wedding names exactly one of each. */
function couple(event: EventShare) {
  if (event.event_type !== 'wedding' || event.people?.length !== 2) return null
  const groom = event.people.find((person) => person.gender === 'male')
  const bride = event.people.find((person) => person.gender === 'female')
  return groom && bride ? [groom.name, bride.name] : null
}

/** Two even lines instead of a full one and a lonely word. */
function balanced(sheet: Sheet, value: string, style: Parameters<Sheet['text']>[1], width: number) {
  const count = sheet.wrap(value, style, width).length
  let narrow = width
  while (count > 1 && narrow > width * 0.5 && sheet.wrap(value, style, narrow - 20).length === count) narrow -= 20
  sheet.text(value, style, 'center', (WIDTH - narrow) / 2)
}

function names(sheet: Sheet, event: EventShare, look: Look) {
  const pair = couple(event)
  // Large when short, smaller when long, so that a full lineage still reads as one name.
  const fit = (value: string, sizes: number[]) => sizes.find((size) => sheet.wrap(value, { size, weight: 700, face: 'title' }, look.width).length <= 2) ?? sizes[sizes.length - 1]
  if (!pair) {
    balanced(sheet, event.title, { size: fit(event.title, [86, 74, 62, 54]), weight: 700, face: 'title', color: look.strong, line: 1.5 }, look.width)
    return
  }
  const size = Math.min(...pair.map((name) => fit(name, [82, 72, 62, 54])))
  const style = { size, weight: 700, face: 'title' as const, color: look.strong, line: 1.45 }
  balanced(sheet, pair[0], style, look.width)
  const y = sheet.y + 34
  sheet.draw((ctx) => {
    ctx.fillStyle = look.line
    for (const side of [-1, 1]) {
      ctx.fillRect(side < 0 ? C - 210 : C + 60, y - 1.5, 150, 3)
      ctx.beginPath(); ctx.moveTo(C + side * 50, y - 10); ctx.lineTo(C + side * 60, y); ctx.lineTo(C + side * 50, y + 10); ctx.lineTo(C + side * 40, y); ctx.fill()
    }
  })
  sheet.textAt('و', { size: 76, weight: 700, face: 'title', color: look.line, line: 1 }, C, y - 46, 90, 'center')
  sheet.gap(72)
  balanced(sheet, pair[1], style, look.width)
}

/** Weekday, day and year side by side, the way a printed invitation sets them. */
function dateRow(sheet: Sheet, date: Date, look: Look) {
  const { weekday, hijri } = gazetteDates(date)
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', options).format(date)
  const top = sheet.y
  sheet.textAt(weekday, { size: 38, weight: 800, color: look.ink, line: 1.4 }, C + 205, top + 46, 210, 'center')
  sheet.textAt(part({ day: 'numeric' }), { size: 88, weight: 800, color: look.strong, line: 1.1 }, C, top + 2, 180, 'center')
  sheet.textAt(part({ month: 'long' }), { size: 32, weight: 800, color: look.ink, line: 1.3 }, C, top + 96, 190, 'center')
  sheet.textAt(part({ year: 'numeric' }), { size: 38, weight: 800, color: look.ink, line: 1.4 }, C - 205, top + 46, 210, 'center')
  sheet.draw((ctx) => { ctx.fillStyle = look.line; ctx.fillRect(C - 100, top + 18, 3, 108); ctx.fillRect(C + 97, top + 18, 3, 108); for (const side of [-1, 1]) { const x = side < 0 ? C - 310 : C + 110; ctx.fillRect(x, top + 36, 200, 2.5); ctx.fillRect(x, top + 106, 200, 2.5) } })
  sheet.gap(148).text(hijri, { size: 27, color: look.quiet, line: 1.6 })
}

function details(sheet: Sheet, event: EventShare, look: Look) {
  const inset = (WIDTH - look.width) / 2
  const place = [event.location_name, event.family_name].filter(Boolean).join(' · ')
  if (place) {
    sheet.gap(16).text(event.location_name ? 'المكان' : 'العائلة', { size: 26, color: look.quiet, line: 1.5 }, 'center', inset)
    sheet.text(place, { size: 36, weight: 800, color: look.ink, line: 1.5 }, 'center', inset)
  }
  const style = { size: 32, color: look.ink, line: 1.75 }
  const lines = sheet.wrap(event.description ?? '', style, look.width)
  if (lines.length) sheet.gap(16).text(lines.length > 6 ? `${lines.slice(0, 5).join('\n')}…` : lines.join('\n'), style, 'center', inset)
  if (!couple(event)) {
    const listed = (event.people ?? []).map((person) => person.name).filter((name) => name && !event.title.includes(name))
    if (listed.length) sheet.gap(12).text(listed.slice(0, 6).join(' · '), { size: 28, weight: 700, color: look.quiet, line: 1.7 }, 'center', inset)
  }
}

function words(sheet: Sheet, event: EventShare, look: Look) {
  const inset = (WIDTH - look.width) / 2
  const date = dayOf(event.event_date)
  const ahead = Boolean(date && date.getTime() > Date.now() - 12 * 3600_000)
  sheet.text(event.event_type === 'wedding' && ahead ? 'يسعدنا أن تشاركونا الفرح' : kickers[event.event_type] ?? kickers.other, { size: 32, weight: 800, color: look.line, line: 1.5 }, 'center', inset).gap(6)
  names(sheet, event, look)
  sheet.gap(24)
  if (date) dateRow(sheet, date, look)
  details(sheet, event, look)
  const blessing = eventBlessing(event.event_type, event.description ?? null)
  if (blessing) sheet.gap(22).text(blessing, { size: 44, weight: 700, face: 'story', color: look.strong, line: 1.6 }, 'center', inset)
  sheet.text(prayers[event.event_type] ?? '', { size: 27, color: look.quiet, line: 1.75 }, 'center', inset + 20)
}

function signature(sheet: Sheet, top: number, color: string, soft: string) {
  const site = `${window.location.host}${import.meta.env.BASE_URL}`.replace(/\/$/, '')
  sheet.textAt('صلة القرابة، سجل أهل البلد', { size: 28, weight: 700, color }, C, top, 800, 'center')
  sheet.textAt(site, { size: 25, color: soft }, C, top + 44, 800, 'center')
}

function archPhoto(sheet: Sheet, photo: HTMLImageElement, x: number, y: number, w: number, h: number, border?: string) {
  sheet.draw((ctx) => {
    ctx.save(); archPath(ctx, x, y, w, h); ctx.clip(); cover(ctx, photo, x, y, w, h); ctx.restore()
    if (border) { archPath(ctx, x, y, w, h); ctx.lineWidth = 12; ctx.strokeStyle = border; ctx.stroke() }
  })
}

type Design = (sheet: Sheet, event: EventShare, type: string, tone: Tone, photo: HTMLImageElement | null) => Promise<Blob>
const picture = (type: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200">${emblem(type, 0, 0, 300)}</svg>`

const gate: Design = (sheet, event, type, tone, photo) => {
  const door = { x: C - 350, y: 262, w: 700, bottom: 0 }
  if (photo) archPhoto(sheet, photo, door.x + 18, door.y + 18, door.w - 36, 560)
  else sheet.svg(picture(type), C - 219, 306, 438, 292)
  sheet.y = photo ? 868 : 612
  words(sheet, event, { ink: '#2A2119', quiet: '#5E5143', strong: tone.main, line: tone.accent, width: 610 })
  const height = Math.max(1440, Math.ceil(sheet.y + 40 + 150))
  door.bottom = height - 150
  signature(sheet, height - 118, '#FFFFFF', '#F6D79A')
  sheet.behind(gateArt(WIDTH, height, tone, door), height)
  return sheet.paint(height)
}

const mat: Design = (sheet, event, type, tone, photo) => {
  const plate = photo ? { cy: 420, inner: 200, outer: 278 } : { cy: 360, inner: 148, outer: 218 }
  if (photo) sheet.draw((ctx) => { ctx.save(); ctx.beginPath(); ctx.arc(C, plate.cy, plate.inner, 0, Math.PI * 2); ctx.clip(); cover(ctx, photo, C - plate.inner, plate.cy - plate.inner, plate.inner * 2, plate.inner * 2); ctx.restore() })
  else sheet.svg(picture(type), C - 135, plate.cy - 88, 270, 180)
  sheet.y = plate.cy + plate.outer + 38
  words(sheet, event, { ink: '#2A2119', quiet: '#5E5143', strong: tone.main, line: tone.accent, width: 740 })
  const height = Math.max(1440, Math.ceil(sheet.y + 34 + 96 + 130))
  signature(sheet, height - 216, tone.main, '#5E5143')
  sheet.behind(matArt(WIDTH, height, tone, plate), height)
  return sheet.paint(height)
}

const Village = ({ type }: { type: string }) => <svg viewBox="0 0 360 192" preserveAspectRatio="xMidYMax slice">
  <g transform="translate(0 -2)">
    <Palm x={16} height={86} delay={0} /><Palm x={344} height={92} delay={0} />
    <House x={30} w={92} h={44} wall="#FBF4E4" door="#14506E" trim="#C4602B" plates /><House x={238} w={92} h={44} wall="#E9B04A" door="#A1481A" trim="#FBF4E4" plates />
    <path d="M0 128h360v68H0z" fill="#4A2114" /><path d="M0 128h360v3H0z" fill="#E9B04A" />
    {type === 'wedding' && <><Man x={164} groom /><Woman x={198} toub="#C22F2B" trim="#E9B04A" /><Daluka x={256} y={108} scale={0.66} /><Woman x={290} toub="#1F6F8F" trim="#BFE0EC" /><Man x={76} /><Woman x={108} toub="#2F6B41" trim="#CFE6C9" /></>}
    {(type === 'birth' || type === 'naming') && <><path d="M160 96h52c0 17-9 24-26 24s-26-7-26-24z" fill="#C4602B" /><path d="m165 103 6 6 6-6 6 6 6-6 6 6 6-6 6 6" fill="none" stroke="#FBF4E4" strokeWidth="2.500" /><circle cx="177" cy="92" r="7" fill="#7A4A2C" /><path d="M183 96c2-8 21-8 24 0z" fill="#FBF4E4" /><path d="M166 119v12M206 119v12" stroke="#6E3B1E" strokeWidth="4" /><Woman x={138} toub="#1F6F8F" trim="#E9B04A" /><Man x={234} /></>}
    {type === 'graduation' && <><Man x={164} cap /><Woman x={200} toub="#8A3B5C" trim="#F0C5D3" /><Man x={78} /></>}
    {!['wedding', 'birth', 'naming', 'graduation'].includes(type) && <><Man x={150} /><Daluka x={188} y={106} scale={0.74} /><Woman x={224} toub="#1F6F8F" trim="#BFE0EC" /></>}
  </g>
</svg>

const nile: Design = (sheet, event, type, tone, photo) => {
  if (photo) archPhoto(sheet, photo, C - 235, 150, 470, 540, tone.gold)
  else sheet.svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 0 100 80"><path d="M4 4a46 46 0 1 0 76 0 40 40 0 1 1-76 0z" fill="${tone.gold}"/><path d="m42 10 5 12 13 1-10 8 3 13-11-7-11 7 3-13-10-8 13-1z" fill="${tone.gold}"/></svg>`, C - 100, 126, 200, 160)
  sheet.y = photo ? 730 : 336
  words(sheet, event, { ink: '#FFFAF0', quiet: '#EBDDC8', strong: '#FFFFFF', line: tone.gold, width: 860 })
  const scene = 576
  const height = Math.max(1440, Math.ceil(sheet.y + scene - 20))
  sheet.svg(markupOf(<Village type={type} />), 0, height - scene, WIDTH, scene)
  signature(sheet, height - 108, '#FFFFFF', '#F6D79A')
  sheet.behind(nightArt(WIDTH, height, tone, true), height)
  return sheet.paint(height)
}

function mourning(sheet: Sheet, event: EventShare, photo: HTMLImageElement | null) {
  const look: Look = { ink: '#2E3A40', quiet: '#5B6569', strong: '#26323A', line: '#6B5B3C', width: 780 }
  sheet.y = 330
  sheet.text(eventBlessing('death', event.description ?? null), { size: 54, weight: 700, face: 'story', color: look.line, line: 1.6 }).gap(16)
  if (photo) { archPhoto(sheet, photo, C - 190, sheet.y, 380, 440); sheet.gap(466) }
  const size = sheet.wrap(event.title, { size: 76, weight: 700, face: 'story' }, look.width).length <= 2 ? 76 : 58
  sheet.text(event.title, { size, weight: 700, face: 'story', color: look.strong, line: 1.55 }, 'center', 150).gap(20)
  const date = dayOf(event.event_date)
  if (date) { const { weekday, hijri, gregorian } = gazetteDates(date); sheet.text(`${weekday}، ${gregorian}`, { size: 34, weight: 700, color: look.ink }).text(hijri, { size: 28, color: look.quiet }) }
  details(sheet, event, look)
  sheet.gap(26).text(prayers.death, { size: 38, weight: 700, face: 'story', color: look.quiet, line: 1.75 }, 'center', 170)
  const height = Math.max(1300, Math.ceil(sheet.y + 210))
  signature(sheet, height - 176, look.ink, look.quiet)
  sheet.behind(mourningArt(WIDTH, height), height)
  return sheet.paint(height)
}

/** One occasion as a card to send: the news' own first picture takes the place of the ornament when there is one. */
export async function inviteOf(shared: EventShare, style = 'gate'): Promise<Blob> {
  const sheet = await Sheet.create('#FFFDF7')
  let event = shared
  // Lists carry names only; a wedding needs to know who the groom is.
  if (event.event_type === 'wedding' && event.people?.length === 2 && event.people.some((person) => person.gender === undefined)) {
    const { data } = await supabase!.from('event_people').select('people(full_name,gender)').eq('event_id', event.id)
    const people = ((data ?? []) as unknown as { people: { full_name: string; gender: string | null } | null }[]).flatMap((row) => row.people ? [{ name: row.people.full_name, gender: row.people.gender }] : [])
    if (people.length === 2) event = { ...event, people }
  }
  const photo = event.photos?.[0] ? await loadMemoryPhoto(event.photos[0]).then(loadImage).catch((): null => null) : null
  if (event.event_type === 'death') return mourning(sheet, event, photo)
  const type = event.event_type in TONES ? event.event_type : 'general'
  return ({ gate, mat, nile }[style] ?? gate)(sheet, event, type, TONES[type], photo)
}
