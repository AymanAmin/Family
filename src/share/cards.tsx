import { supabase } from '../lib/supabase'
import { contributionLine, personsAdded, type Contributor } from '../lib/contributors'
import EventScene from '../components/EventScene'
import { HousePicture } from '../components/HouseCard'
import { gazetteDates } from '../components/GazetteMasthead'
import { roadLabel, type KinshipPathStep } from '../components/KinshipPathGraph'
import { eventBlessing, eventGlyphLabel } from '../lib/eventTypes'
import { childrenCount, descendantsCount, generationsCount, shortName, stepsCount, wivesCount } from '../lib/arabicText'
import { loadMemoryPhoto } from '../lib/memories'
import { isInvite } from './styles'
import { cover, INK, loadImage, PAD, Sheet, WIDTH, markupOf, type SharePerson } from './sheet'

const INNER = WIDTH - PAD * 2
const longDate = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })
const dateText = (value?: string | null) => value ? longDate.format(new Date(value)) : ''

type PersonRow = { id: string; full_name: string; gender: string | null; birth_year: number | null; is_deceased: boolean; death_date: string | null; description: string | null; photo_url: string | null; families?: { name?: string } | { name?: string }[] | null }
type KinRow = { related_person_id: string; full_name: string; gender: string | null; relation_type: string; relation_detail: string | null }

function database() {
  if (!supabase) throw new Error('الاتصال بقاعدة البيانات غير متاح.')
  return supabase
}

/** Adds published photos. A missing photo simply leaves the drawn portrait. */
async function withPhotos(people: SharePerson[]): Promise<Map<string, string>> {
  const ids = [...new Set(people.map((person) => person.id).filter((id): id is string => Boolean(id)))]
  const photos = new Map<string, string>()
  for (let start = 0; start < ids.length; start += 100) {
    const { data } = await database().from('people').select('id,photo_url').eq('status', 'approved').in('id', ids.slice(start, start + 100))
    for (const row of data ?? []) if (typeof row.photo_url === 'string' && row.photo_url.startsWith('https://')) photos.set(row.id, row.photo_url)
  }
  people.forEach((person) => { if (person.id) person.photo ??= photos.get(person.id) ?? null })
  return photos
}

async function loadPerson(id: string): Promise<PersonRow> {
  const { data, error } = await database().from('people')
    .select('id,full_name,gender,birth_year,is_deceased,death_date,description,photo_url,families(name)')
    .eq('id', id).eq('status', 'approved').maybeSingle()
  if (error || !data) throw new Error('لا يمكن مشاركة شخص غير معتمد أو غير متاح.')
  return data as PersonRow
}

const relationTitles: Array<[string, string]> = [
  ['great_grandparent', 'الأجداد الأعلى'], ['grandparent', 'الأجداد والجدات'], ['parent', 'الوالدان'], ['spouse', 'الزوج / الزوجة'],
  ['child', 'الأبناء والبنات'], ['grandchild', 'الأحفاد'], ['great_grandchild', 'أبناء الأحفاد'], ['sibling', 'الإخوة والأخوات'],
  ['paternal_uncle', 'الأعمام'], ['paternal_aunt', 'العمات'], ['maternal_uncle', 'الأخوال'], ['maternal_aunt', 'الخالات'],
  ['paternal_parent_sibling', 'أشقاء الأب'], ['maternal_parent_sibling', 'أشقاء الأم'], ['parent_sibling', 'أشقاء الوالدين'],
  ['paternal_uncle_child', 'أبناء العم'], ['paternal_aunt_child', 'أبناء العمة'], ['maternal_uncle_child', 'أبناء الخال'], ['maternal_aunt_child', 'أبناء الخالة'],
  ['cousin', 'أبناء العمومة والخؤولة'], ['nephew', 'أبناء الإخوة'], ['niece', 'بنات الإخوة'], ['guardian', 'الولاية والوصاية'], ['other', 'صلات أخرى'],
]

async function loadKin(id: string, extended: boolean) {
  const [direct, more] = await Promise.all([
    database().rpc('get_person_kinship', { p_person_id: id }),
    extended ? database().rpc('get_person_extended_kinship', { p_person_id: id }) : Promise.resolve({ data: [], error: null }),
  ])
  if (direct.error) throw new Error('تعذر تحميل أقارب هذا الشخص الآن.')
  const groups = new Map<string, SharePerson[]>()
  for (const row of [...(direct.data ?? []), ...(more.data ?? [])] as KinRow[]) {
    const bucket = groups.get(row.relation_type) ?? []
    if (!bucket.some((item) => item.id === row.related_person_id)) bucket.push({ id: row.related_person_id, name: row.full_name, gender: row.gender, side: row.relation_detail })
    groups.set(row.relation_type, bucket)
  }
  for (const type of ['parent', 'grandparent']) groups.get(type)?.sort((a, b) => Number(a.gender === 'female') - Number(b.gender === 'female'))
  return groups
}

const spouseTitle = (rows: SharePerson[]) => rows[0]?.gender === 'male' ? 'الزوج' : rows.length > 1 ? 'الزوجات' : 'الزوجة'
const titleOf = (type: string, rows: SharePerson[]) => type === 'spouse' ? spouseTitle(rows) : relationTitles.find(([id]) => id === type)?.[1] ?? 'صلات أخرى'
const mercy = (gender?: string | null) => gender === 'female' ? 'رحمها الله' : 'رحمه الله'

function hero(sheet: Sheet, person: SharePerson, kicker?: string) {
  if (kicker) sheet.text(kicker, { size: 28, weight: 700, color: INK.clay })
  sheet.gap(12)
  sheet.arch(person, WIDTH / 2 - 125, sheet.y, 250, 296, INK.ochre, 10)
  sheet.gap(296 + 22)
  sheet.text(person.name, { size: 50, weight: 800, color: INK.nile, line: 1.4 })
}

export async function personCard(id: string) {
  const [person, groups] = await Promise.all([loadPerson(id), loadKin(id, false)])
  await withPhotos([...groups.values()].flat())
  const family = (Array.isArray(person.families) ? person.families[0]?.name : person.families?.name) ?? ''
  const sheet = await Sheet.create()
  sheet.banner(person.is_deceased ? INK.slate : INK.nile)
  hero(sheet, { name: person.full_name, gender: person.gender, photo: person.photo_url })
  if (person.is_deceased) sheet.text(mercy(person.gender), { size: 42, weight: 700, face: 'story', color: INK.clay })
  const facts = [
    person.birth_year ? `مواليد ${person.birth_year}` : '',
    person.is_deceased && person.death_date ? `${person.gender === 'female' ? 'توفيت' : 'توفي'} ${dateText(person.death_date)}` : '',
    family,
  ]
  sheet.gap(10).chips(facts)
  if (person.description) sheet.gap(4).text(person.description, { size: 30, color: INK.muted, line: 1.75 })
  sheet.gap(30)
  for (const [type] of relationTitles) {
    const rows = groups.get(type)
    if (rows?.length) sheet.heading(titleOf(type, rows), rows.length).people(rows).gap(14)
  }
  if (!groups.size) sheet.text('لم تُسجّل علاقات لهذا الشخص بعد.', { size: 28, color: INK.muted })
  return sheet.finish()
}

/** Family tree of one person: elders above, children below, joined by a stem. */
export async function treeCard(id: string) {
  const [person, groups] = await Promise.all([loadPerson(id), loadKin(id, true)])
  await withPhotos([...groups.values()].flat())
  const sheet = await Sheet.create()
  sheet.banner()
  sheet.text(`شجرة ${shortName(person.full_name)}`, { size: 54, weight: 800, color: INK.nile, line: 1.4 }).gap(24)
  const show = (type: string) => {
    const rows = groups.get(type)
    if (!rows?.length) return false
    sheet.heading(titleOf(type, rows), rows.length).people(rows)
    groups.delete(type)
    return true
  }
  if (show('great_grandparent')) sheet.stem()
  const parents = groups.get('parent') ?? []
  const elders = groups.get('grandparent') ?? []
  const father = parents.length <= 2 ? parents.find((row) => row.gender === 'male') : undefined
  const mother = parents.length <= 2 ? parents.find((row) => row.gender === 'female') : undefined
  if (father && mother && elders.length) {
    const branch = (owner: string, parent: SharePerson, fill: string, accent: string) => {
      const own = elders.filter((row) => row.side === `من جهة ${owner}`)
      return { title: own.length === 2 ? `والدا ${owner}` : own[0]?.gender === 'female' ? `والدة ${owner}` : `والد ${owner}`, elders: own, parent: { ...parent, note: owner }, fill, accent }
    }
    const rest = elders.filter((row) => row.side !== 'من جهة الأب' && row.side !== 'من جهة الأم')
    if (rest.length) sheet.heading('الأجداد والجدات').people(rest)
    sheet.ancestry([branch('الأب', father, '#E6F0F4', INK.nile), branch('الأم', mother, '#FAECE2', INK.clayBright)]).stem()
    groups.delete('parent')
    groups.delete('grandparent')
  } else for (const type of ['grandparent', 'parent']) if (show(type)) sheet.stem()
  hero(sheet, { name: person.full_name, gender: person.gender, photo: person.photo_url })
  if (person.is_deceased) sheet.text(mercy(person.gender), { size: 38, weight: 700, face: 'story', color: INK.clay })
  sheet.gap(20)
  for (const type of ['spouse', 'child', 'grandchild', 'great_grandchild']) if (groups.get(type)?.length) { sheet.stem(); show(type) }
  sheet.gap(18)
  for (const [type] of relationTitles) if (show(type)) sheet.gap(14)
  return sheet.finish()
}

export async function thanksCard(people: Array<{ person_id: string; full_name: string; gender: string | null; photo_url: string | null; people_count: number; total_count: number }>, total: number) {
  const sheet = await Sheet.create()
  sheet.banner()
  sheet.text('شكرًا لكم', { size: 110, weight: 700, face: 'title', color: INK.clay, line: 1.35 })
  sheet.text(`بفضلكم صار في سجل البلد ${personsAdded(total)}، اسمًا بعد اسم.`, { size: 32, color: INK.muted, line: 1.7 }).gap(28)
  sheet.people(people.slice(0, 24).map((row) => ({ id: row.person_id, name: row.full_name, gender: row.gender, photo: row.photo_url, note: contributionLine(row as Contributor) })))
  return sheet.finish()
}

export async function inviteCard(people: number) {
  const sheet = await Sheet.create()
  sheet.banner()
  sheet.text('هل اسمك في سجل البلد؟', { size: 84, weight: 700, face: 'title', color: INK.clay, line: 1.45 }).gap(14)
  if (people > 0) sheet.text(`سجّلنا حتى الآن ${personsAdded(people)} من أهلنا.`, { size: 40, weight: 700, line: 1.7 })
  sheet.text('ابحث عن اسمك، وأجب عن أسئلة قصيرة عن والديك وأجدادك، وساعدنا نكمل شجرة الأهل.', { size: 36, color: INK.muted, line: 1.8 }).gap(20)
  sheet.chips(['بلا حساب لتبدأ', 'من هاتفك', 'في دقائق'])
  return sheet.finish()
}

export type LineageShare = {
  root: SharePerson; lineage: string; spouses: string[]; stats: Array<{ value: string; label: string }>
  path: SharePerson[]; branches: SharePerson[]; generations: SharePerson[][]
}

export async function lineageCard(data: LineageShare) {
  await withPhotos([data.root, ...data.path, ...data.branches, ...data.generations.flat()])
  const sheet = await Sheet.create()
  sheet.banner()
  hero(sheet, data.root, 'الجد الأعلى')
  sheet.text(data.lineage, { size: 32, weight: 700, color: INK.clay })
  if (data.spouses.length) sheet.text(`${data.spouses.length > 1 ? 'الزوجات' : 'الزوجة'}: ${data.spouses.join('، ')}`, { size: 28, color: INK.muted, line: 1.7 })
  sheet.gap(18).chips(data.stats.filter((item) => /\d/.test(item.value)).map((item) => `${item.value} ${item.label}`)).gap(26)
  if (data.path.length > 1) {
    sheet.heading('الطريق من الجد الأعلى')
    data.path.slice(1).forEach((person, index) => { if (index) sheet.stem(36); sheet.people([person]) })
    sheet.gap(14)
  }
  if (data.branches.length) sheet.heading('الفروع', data.branches.length).people(data.branches).gap(14)
  data.generations.forEach((rows, index) => {
    if (index === 0 && rows.length === 1 && !data.generations[1]?.length) return
    sheet.heading(index === 0 ? `فرع ${shortName(rows[0].name)}` : index === 1 ? 'الأبناء والبنات' : index === 2 ? 'الأحفاد' : `الجيل ${index + 1}`, rows.length).people(rows).gap(14)
  })
  return sheet.finish()
}

export type HouseholdShare = {
  id: string; husband: SharePerson; lineage: string; wives: number; children: number; descendants: number; generations: number
  groups: Array<{ wife: SharePerson | null; children: SharePerson[] }>
}

const wifeOrder = ['الزوجة الأولى', 'الزوجة الثانية', 'الزوجة الثالثة', 'الزوجة الرابعة']

export async function householdCard(data: HouseholdShare) {
  await withPhotos([data.husband, ...data.groups.flatMap((group) => [group.wife, ...group.children]).filter((item): item is SharePerson => Boolean(item))])
  const sheet = await Sheet.create()
  sheet.banner()
  const width = 620
  const height = Math.round(width * 112 / 160)
  const left = (WIDTH - width) / 2
  sheet.svg(markupOf(<HousePicture seedKey={data.id} />), left, sheet.y - 30, width, height)
  const ground = sheet.y - 30 + height
  sheet.arch(data.husband, WIDTH / 2 - 88, ground - 212, 176, 212, null)
  sheet.draw((ctx) => { ctx.fillStyle = '#B9773F'; ctx.fillRect(PAD, ground - 2, INNER, 14) })
  sheet.y = ground + 36
  sheet.text(`أسرة ${data.husband.name}`, { size: 50, weight: 800, color: INK.nile, line: 1.4 })
  sheet.text(data.lineage, { size: 29, color: INK.muted, line: 1.7 })
  sheet.gap(14).chips([
    data.wives ? wivesCount(data.wives) : '', childrenCount(data.children),
    data.descendants > data.children ? descendantsCount(data.descendants) : '', data.generations > 1 ? generationsCount(data.generations) : '',
  ]).gap(26)
  let order = 0
  data.groups.forEach((group, index) => {
    const single = data.groups.filter((item) => item.wife).length === 1
    const kicker = group.wife ? single ? 'الزوجة' : wifeOrder[order++] ?? 'زوجة' : 'الأبناء'
    const close = sheet.panel(INK.card, 44)
    sheet.gate(kicker, group.wife?.name ?? 'لم تُحدد والدتهم بعد', childrenCount(group.children.length), index % 2 ? INK.clay : INK.nile, group.wife ?? undefined)
    sheet.gap(30)
    if (group.children.length) sheet.people(group.children, { inset: PAD + 20 })
    else sheet.text('لا أبناء مسجلون بعد', { size: 27, color: INK.muted }).gap(26)
    close()
    sheet.gap(34)
  })
  return sheet.finish()
}

type FamilyMemberRow = { people: { id: string; full_name: string; gender: string | null; status: string } | { id: string; full_name: string; gender: string | null; status: string }[] | null }

export async function familyCard(id: string) {
  const db = database()
  const [family, memberships, direct] = await Promise.all([
    db.from('families').select('id,name,origin_place,description').eq('id', id).eq('status', 'approved').maybeSingle(),
    db.from('person_family_memberships').select('person_id,people!inner(id,full_name,gender,status)').eq('family_id', id).eq('status', 'approved').eq('people.status', 'approved').order('is_primary', { ascending: false }),
    db.from('people').select('id,full_name,gender').eq('family_id', id).eq('status', 'approved').order('full_name'),
  ])
  if (family.error || !family.data) throw new Error('لا يمكن مشاركة عائلة غير معتمدة أو غير متاحة.')
  const members = new Map<string, SharePerson>()
  for (const row of (memberships.data ?? []) as unknown as FamilyMemberRow[]) {
    const person = Array.isArray(row.people) ? row.people[0] : row.people
    if (person?.id) members.set(person.id, { id: person.id, name: person.full_name, gender: person.gender })
  }
  for (const person of direct.data ?? []) if (!members.has(person.id)) members.set(person.id, { id: person.id, name: person.full_name, gender: person.gender })
  const people = [...members.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar'))
  await withPhotos(people)
  const sheet = await Sheet.create()
  sheet.banner()
  sheet.svg(markupOf(<HousePicture seedKey={id} />), (WIDTH - 480) / 2, sheet.y - 40, 480, 336)
  sheet.draw((ctx) => { ctx.fillStyle = '#B9773F'; ctx.fillRect(PAD, 334 + 324, INNER, 12) })
  sheet.gap(340)
  sheet.text(family.data.name, { size: 52, weight: 800, color: INK.nile, line: 1.4 }).gap(12)
  sheet.chips([family.data.origin_place ?? '', people.length ? `الأفراد: ${people.length}` : ''])
  sheet.text(family.data.description ?? '', { size: 30, color: INK.muted, line: 1.75 }).gap(28)
  if (people.length) sheet.heading('أهل العائلة').people(people)
  else sheet.text('لم يُضف أفراد لهذه العائلة بعد.', { size: 28, color: INK.muted })
  return sheet.finish()
}

export type EventShare = { id: string; event_type: string; title: string; description?: string | null; event_date?: string | null; location_name?: string | null; family_name?: string | null; people?: { name: string; gender?: string | null }[]; photos?: string[] }

export const prayers: Record<string, string> = {
  death: 'أحسن الله عزاءكم، وغفر لميتكم ورحمه رحمة واسعة، وأسكنه فسيح جناته.',
  wedding: 'نسأل الله أن يؤلف بين قلبيهما، ويرزقهما السعادة والمودة والذرية الصالحة.',
  birth: 'نسأل الله أن يجعله قرة عين لوالديه، وأن ينبته نباتًا حسنًا.',
  naming: 'نسأل الله أن يحفظه ويرزقه الصحة والعافية والبركة في العمر.',
  graduation: 'نسأل الله أن يفتح لكم أبواب الخير، ويجعل علمكم نافعًا مباركًا.',
}
const storyTone: Record<string, string> = { wedding: INK.clay, birth: INK.palm, naming: INK.palm, graduation: '#80570B', death: INK.pressMuted }

/** One story as a page of the local paper, the way it looks inside the platform. */
export async function eventCard(event: EventShare, style?: string) {
  if (isInvite(event.event_type)) return (await import('./invites')).inviteOf(event, style)
  const tone = storyTone[event.event_type] ?? INK.nile
  const sheet = await Sheet.create(INK.paper)
  const { weekday, hijri, gregorian } = gazetteDates()
  sheet.gap(38).text('أخبار البلد', { size: 104, weight: 700, face: 'title', color: INK.press, line: 1.35 })
  const line = (y: number, height: number) => sheet.draw((ctx) => { ctx.fillStyle = INK.press; ctx.fillRect(PAD, y, INNER, height) })
  sheet.gap(14)
  line(sheet.y, 4); line(sheet.y + 9, 2)
  const dates = sheet.y + 18
  sheet.textAt(hijri, { size: 27, color: INK.press }, WIDTH - PAD, dates, 400)
  sheet.textAt(weekday, { size: 28, weight: 700, color: INK.press }, WIDTH / 2, dates, 300, 'center')
  sheet.textAt(gregorian, { size: 27, color: INK.press }, PAD, dates, 400, 'left')
  line(dates + 48, 2)
  sheet.y = dates + 76
  const picture = sheet.y
  // The news' own first picture; the drawing stands in when there is none or it cannot be read.
  const photo = event.photos?.[0] ? await loadMemoryPhoto(event.photos[0]).then(loadImage).catch((): null => null) : null
  const tall = photo ? Math.round(INNER * 0.66) : INNER / 2
  if (photo) sheet.draw((ctx) => { ctx.save(); ctx.beginPath(); ctx.rect(PAD, picture, INNER, tall); ctx.clip(); cover(ctx, photo, PAD, picture, INNER, tall); ctx.restore() })
  else sheet.svg(markupOf(<EventScene type={event.event_type} />), PAD, picture, INNER, tall)
  sheet.draw((ctx) => { ctx.lineWidth = 3; ctx.strokeStyle = INK.press; ctx.strokeRect(PAD, picture, INNER, tall) })
  sheet.gap(tall + 30)
  sheet.text([eventGlyphLabel(event.event_type), dateText(event.event_date)].filter(Boolean).join('  |  '), { size: 31, weight: 800, color: tone }, 'right')
  sheet.text(event.title, { size: 70, weight: 700, face: 'story', color: INK.press, line: 1.4 }, 'right').gap(8)
  // A picture for a chat: the opening lines, and the link has the rest.
  const words = { size: 34, color: INK.press, line: 1.8 }
  const lines = sheet.wrap(event.description ?? '', words, INNER)
  const cut = lines.length > 9
  sheet.text(cut ? `${lines.slice(0, 7).join('\n')}…` : event.description ?? '', words, 'right')
  if (cut) sheet.gap(6).text('اقرأ الخبر كاملًا في صلة القرابة', { size: 32, weight: 800, color: tone }, 'right')
  const place = [event.location_name, event.family_name].filter(Boolean).join(' · ')
  sheet.gap(10).text(place, { size: 30, weight: 700, color: INK.pressMuted }, 'right')
  const people = (event.people ?? []).map((person) => person.name).filter(Boolean)
  if (people.length) sheet.text(people.join('  ·  '), { size: 30, weight: 700, color: INK.nile, line: 1.7 }, 'right')
  const blessing = eventBlessing(event.event_type, event.description ?? null)
  const prayer = prayers[event.event_type]
  if (blessing || prayer) {
    sheet.gap(28)
    line(sheet.y, 2)
    sheet.gap(24)
    sheet.text(blessing, { size: 48, weight: 700, face: 'story', color: tone, line: 1.55 })
    sheet.text(prayer ?? '', { size: 28, color: INK.pressMuted, line: 1.8 }, 'center', PAD + 60)
  }
  return sheet.gap(10).finish(event.event_type === 'death' ? 'صلة القرابة، سجل أهل البلد' : undefined)
}

export type KinshipShare = { sentence: string; detail: string; blood: boolean; marriage: boolean; path: KinshipPathStep[] }

/** The kinship sentence, then the road from one person to the other. */
export async function kinshipCard(share: KinshipShare) {
  const people: SharePerson[] = share.path.map((step) => ({ id: step.person_id, name: step.full_name, gender: step.gender }))
  await withPhotos(people)
  const sheet = await Sheet.create()
  sheet.banner()
  sheet.text(share.sentence, { size: 60, weight: 800, color: INK.clay, line: 1.5 }).gap(16)
  sheet.chips([share.blood ? 'قرابة نسب' : share.marriage ? 'قرابة زواج' : 'صلة مسجلة', stepsCount(Math.max(0, share.path.length - 1))])
  sheet.text(share.detail, { size: 29, color: INK.muted, line: 1.75 }).gap(34)

  const cardWidth = 640
  const archWidth = 120
  const centreOf = (index: number) => index % 2 ? PAD + 26 + archWidth / 2 + (cardWidth - archWidth - 52) : WIDTH - PAD - 26 - archWidth / 2
  share.path.forEach((step, index) => {
    if (index > 0) {
      const top = sheet.y
      const from = centreOf(index - 1)
      const to = centreOf(index)
      const label = roadLabel(share.path[index - 1], step)
      const width = Math.max(130, sheet.textWidth(label, { size: 30, weight: 800 }) + 56)
      sheet.draw((ctx) => {
        ctx.strokeStyle = INK.ochre; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.setLineDash([2, 20])
        ctx.beginPath(); ctx.moveTo(from, top + 8); ctx.bezierCurveTo(from, top + 60, to, top + 44, to, top + 100); ctx.stroke(); ctx.setLineDash([])
        ctx.fillStyle = INK.clay; ctx.beginPath(); ctx.ellipse((from + to) / 2, top + 54, width / 2, 30, 0, 0, Math.PI * 2); ctx.fill()
      })
      sheet.textAt(label, { size: 30, weight: 800, color: '#FFFFFF', line: 1.2 }, (from + to) / 2, top + 34, width, 'center')
      sheet.gap(108)
    }
    const end = index === 0 || index === share.path.length - 1
    const x = index % 2 ? PAD : WIDTH - PAD - cardWidth
    const top = sheet.y
    const lines = sheet.wrap(step.full_name, { size: 35, weight: 800 }, cardWidth - archWidth - 90).length
    const height = Math.max(178, lines * 50 + 40)
    sheet.draw((ctx) => {
      ctx.fillStyle = end ? '#FBEFD0' : INK.card; ctx.strokeStyle = end ? INK.ochre : INK.rule; ctx.lineWidth = end ? 5 : 2
      ctx.beginPath(); ctx.roundRect?.(x, top, cardWidth, height, 26); if (!ctx.roundRect) ctx.rect(x, top, cardWidth, height); ctx.fill(); ctx.stroke()
    })
    sheet.arch(people[index], x + cardWidth - 26 - archWidth, top + (height - 142) / 2, archWidth, 142, step.gender === 'female' ? INK.clayBright : INK.nile)
    sheet.textAt(step.full_name, { size: 35, weight: 800, line: 1.42 }, x + cardWidth - archWidth - 52, top + (height - lines * 50) / 2, cardWidth - archWidth - 90)
    sheet.gap(height)
  })
  return sheet.gap(12).finish()
}
