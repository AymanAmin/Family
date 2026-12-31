/** Ornaments of the old Nubian house, wedding and table, as SVG strings: plaster relief, palm-mat weave, woven plates, jirtig. */
export type Tone = { deep: string; night: string; main: string; accent: string; gold: string; soft: string }

export const TONES: Record<string, Tone> = {
  wedding: { deep: '#6B1322', night: '#360913', main: '#9A1F2E', accent: '#B4511F', gold: '#E3AE48', soft: '#F6DDD0' },
  birth: { deep: '#0F5468', night: '#0A3444', main: '#1C7488', accent: '#B4511F', gold: '#E9B04A', soft: '#D9ECEE' },
  naming: { deep: '#275838', night: '#12321F', main: '#2F6B41', accent: '#B4511F', gold: '#E9B04A', soft: '#DFEBDC' },
  graduation: { deep: '#12425C', night: '#092A3D', main: '#14506E', accent: '#97650F', gold: '#E9B04A', soft: '#DCE9EF' },
  general: { deep: '#833814', night: '#46200E', main: '#A1481A', accent: '#14506E', gold: '#E9B04A', soft: '#F6DFD1' },
}
export const PLASTER = '#FBF4E4'
const DARK = '#3A2016'

const n = (value: number) => Math.round(value * 10) / 10
export const triangles = (x: number, y: number, width: number, size: number, height: number, fills: string[], down = false) => {
  const count = Math.max(1, Math.round(width / size))
  const step = width / count
  return Array.from({ length: count }, (_, i) => `<path d="M${n(x + i * step)} ${down ? y : y + height}h${n(step)}l${n(-step / 2)} ${down ? height : -height}z" fill="${fills[i % fills.length]}"/>`).join('')
}
const trianglesDown = (x: number, y: number, height: number, size: number, width: number, fills: string[], left = false) => {
  const count = Math.max(1, Math.round(height / size))
  const step = height / count
  return Array.from({ length: count }, (_, i) => `<path d="M${left ? x + width : x} ${n(y + i * step)}v${n(step)}l${left ? -width : width} ${n(-step / 2)}z" fill="${fills[i % fills.length]}"/>`).join('')
}
const diamond = (cx: number, cy: number, w: number, h: number, fill: string) => `<path d="M${n(cx)} ${n(cy - h)}l${w} ${h}l${-w} ${h}l${-w} ${-h}z" fill="${fill}"/>`

/** Tabaq: the round palm-leaf plate woven in dyed rings. */
export function tabaq(cx: number, cy: number, inner: number, outer: number, tone: Tone) {
  const ring = (r1: number, r2: number, count: number, fill: string, turn = 0) => Array.from({ length: count }, (_, i) => {
    const at = (r: number, a: number) => `${n(cx + r * Math.cos(a))} ${n(cy + r * Math.sin(a))}`
    const step = Math.PI * 2 / count
    const a = (i + turn) * step
    return `<path d="M${at(r1, a)}A${r1} ${r1} 0 0 1 ${at(r1, a + step)}L${at(r2, a + step / 2)}z" fill="${fill}"/>`
  }).join('')
  const band = (outer - inner) / 3
  const circle = (r: number, fill: string) => `<circle cx="${cx}" cy="${cy}" r="${n(r)}" fill="${fill}"/>`
  return circle(outer + 7, DARK) + circle(outer, tone.gold)
    + ring(inner + band * 2, outer - 2, 36, tone.main) + circle(inner + band * 2, PLASTER)
    + ring(inner + band, inner + band * 2 - 3, 28, tone.accent, 0.5) + circle(inner + band, tone.main)
    + ring(inner + 4, inner + band - 3, 24, tone.gold) + circle(inner + 5, DARK) + circle(inner, PLASTER)
}

/** One palm branch, the jareed carried and hung at every celebration. Grows from (x, y) towards the angle. */
function frond(x: number, y: number, angle: number, length: number, fill: string) {
  const leaves = Array.from({ length: 11 }, (_, i) => {
    const at = length * (0.16 + i * 0.076)
    const size = length * (0.3 - Math.abs(i - 4) * 0.022)
    return `<path d="M${n(at)} 0q${n(size * 0.35)} ${n(-size * 0.42)} ${n(size)} ${n(-size * 0.46)}q${n(-size * 0.42)} ${n(size * 0.34)} ${n(-size)} ${n(size * 0.46)}z"/><path d="M${n(at)} 0q${n(size * 0.35)} ${n(size * 0.42)} ${n(size)} ${n(size * 0.46)}q${n(-size * 0.42)} ${n(-size * 0.34)} ${n(-size)} ${n(-size * 0.46)}z"/>`
  }).join('')
  return `<g transform="translate(${x} ${y}) rotate(${angle})" fill="${fill}">${leaves}<path d="M0-2.500 ${n(length)}-1v2L0 2.500z"/></g>`
}
const fronds = (fill: string) => frond(150, 178, 200, 138, fill) + frond(150, 178, -20, 138, fill)

/** What each occasion was known by. Drawn on a 300 x 200 field. */
const emblems: Record<string, (tone: Tone) => string> = {
  // The gold crescent on red silk, tied on bride and groom at the jirtig.
  wedding: (t) => fronds('#3C7A4B')
    + `<path d="M66 128q84-34 168 0v30q-84-34-168 0z" fill="#B8232F"/><path d="M66 134q84-34 168 0M66 152q84-34 168 0" fill="none" stroke="#7D1420" stroke-width="2.500"/><path d="M66 128l-22 12 22 18zM234 128l22 12-22 18z" fill="#8E1823"/>`
    + `<path d="M112 28a46 46 0 1 0 76 0 40 40 0 1 1-76 0z" fill="${t.gold}" stroke="#A8741E" stroke-width="2.500" stroke-linejoin="round"/><path d="m150 34 5 12 13 1-10 8 3 13-11-7-11 7 3-13-10-8 13-1z" fill="${t.gold}" stroke="#A8741E" stroke-width="2"/>`
    + Array.from({ length: 9 }, (_, i) => `<circle cx="${82 + i * 17}" cy="${n(141.500 - Math.sin((i + 0.5) / 9 * Math.PI) * 13)}" r="4.600" fill="${i % 2 ? '#FBF4E4' : t.gold}"/>`).join('')
    + `<path d="M150 158v10" stroke="#A8741E" stroke-width="3"/><path d="m150 166 9 13-9 13-9-13z" fill="${t.gold}" stroke="#A8741E" stroke-width="2"/>`,
  // The woven cradle hung from the roof beam, with the blue beads against the eye.
  birth: (t) => `<path d="M58 18h184" stroke="#6E3B1E" stroke-width="11" stroke-linecap="round"/><path d="M88 22 78 106M212 22l10 84" stroke="#6E3B1E" stroke-width="4"/>`
    + `<circle cx="150" cy="62" r="15" fill="none"/><path d="M118 104c4-32 60-34 88 0z" fill="#FFFDF6" stroke="#D9CFB8" stroke-width="2"/><path d="M146 86q26-10 52 14" fill="none" stroke="${t.main}" stroke-width="4"/><circle cx="112" cy="92" r="17" fill="#7A4A2C"/><path d="M95 91c-2-16 9-23 18-23s18 8 16 20c-10-8-22-8-34 3z" fill="#FFFDF6" stroke="#D9CFB8" stroke-width="2"/><path d="M104 95q3 3 6 0M114 95q3 3 6 0" fill="none" stroke="#3A2016" stroke-width="2" stroke-linecap="round"/>`
    + `<path d="M66 104h168c0 46-34 68-84 68s-84-22-84-68z" fill="${t.accent}"/><path d="M66 104h168l-1 12H67z" fill="${t.gold}"/>${triangles(76, 122, 148, 21, 16, [PLASTER])}<path d="M84 146q66 18 132 0" fill="none" stroke="${t.gold}" stroke-width="5"/>`
    + Array.from({ length: 7 }, (_, i) => `<circle cx="${n(99 + i * 17)}" cy="${n(172 + Math.sin((i + 0.5) / 7 * Math.PI) * 14)}" r="5.500" fill="${i % 2 ? PLASTER : '#1F7FA8'}" stroke="#0F5468" stroke-width="1.500"/>`).join(''),
  // The incense burner carried round the house on the seventh day.
  naming: (t) => fronds('#3C7A4B')
    + `<path d="M150 84c-24-18 18-28-2-50-9-11 2-22 9-27-3 14 22 22 11 44-7 14-10 20-18 33z" fill="${t.gold}" opacity=".75"/><path d="M128 88c-16-14 6-22-5-38M176 88c14-14-4-24 6-38" fill="none" stroke="#B9A98A" stroke-width="5" stroke-linecap="round"/>`
    + `<path d="M100 92h100c0 26-16 36-32 41l8 41h-52l8-41c-16-5-32-15-32-41z" fill="${t.accent}"/><ellipse cx="150" cy="92" rx="50" ry="11" fill="#5C2A12"/><ellipse cx="150" cy="93" rx="38" ry="7" fill="#E86A2B"/><path d="m112 104 9 11 9-11 10 11 10-11 10 11 10-11 9 11 9-11" fill="none" stroke="${PLASTER}" stroke-width="4" stroke-linejoin="round"/><path d="M112 174h76v13h-76z" fill="${t.gold}"/>${triangles(130, 148, 40, 13, 13, [PLASTER])}`,
  // The wooden board and reed pen of the khalwa, where reading began.
  graduation: (t) => fronds('#3C7A4B')
    + `<path d="M137 8h26v22h-26z" fill="#8A5A33"/><circle cx="150" cy="17" r="5" fill="${PLASTER}"/><path d="M98 30h104v124q-52 26-104 0z" fill="#A66E3F" stroke="#6E3B1E" stroke-width="4" stroke-linejoin="round"/><path d="M108 40h84v108q-42 20-84 0z" fill="${PLASTER}"/>`
    + `<path d="M120 60h60M116 78h68M124 96h56M116 114h68M130 132h40" stroke="#4A3222" stroke-width="4.500" stroke-linecap="round" stroke-dasharray="17 5 9 5"/><path d="M214 42 176 146l-3 16 11-12 40-103z" fill="${t.gold}" stroke="#8A5A33" stroke-width="2.500" stroke-linejoin="round"/>`
    + `<path d="M58 152h44l6 32H52z" fill="${t.main}"/><ellipse cx="80" cy="152" rx="22" ry="6" fill="#1B1310"/>${triangles(58, 164, 44, 11, 10, [t.gold])}`,
  // The clay coffee pot and cups offered to every guest.
  general: (t) => fronds('#3C7A4B')
    + `<path d="M136 26h28v40c10 22 40 34 40 70 0 32-24 48-54 48s-54-16-54-48c0-36 30-48 40-70z" fill="${t.main}"/><path d="M130 20h40v10h-40z" fill="${t.gold}"/><path d="M150 6v14" stroke="${t.gold}" stroke-width="6" stroke-linecap="round"/><path d="M164 42 206 24" stroke="${t.main}" stroke-width="11" stroke-linecap="round"/><path d="M203 132c34 4 40-40 12-50-14-5-26 0-34 8" fill="none" stroke="${t.main}" stroke-width="10"/>`
    + `<path d="M100 122h100M98 152h104" stroke="${t.gold}" stroke-width="4"/>${triangles(104, 128, 92, 23, 18, [PLASTER])}<path d="M46 156h40l-6 28H52zM214 156h40l-6 28h-28z" fill="${PLASTER}" stroke="${t.accent}" stroke-width="3"/>`,
}
export const emblem = (type: string, x: number, y: number, width: number) =>
  `<g transform="translate(${n(x)} ${n(y)}) scale(${n(width / 3) / 100})">${(emblems[type] ?? emblems.general)(TONES[type] ?? TONES.general)}</g>`

const svg = (width: number, height: number, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${body}</svg>`
const archTop = (x: number, y: number, w: number, bottom: number) => `M${x} ${n(bottom)}V${n(y + w / 2)}a${w / 2} ${w / 2} 0 0 1 ${w} 0V${n(bottom)}z`

/** البوابة: a whitewashed house front with its stepped crown, relief, set-in plates and arched doorway. */
export function gateArt(width: number, height: number, tone: Tone, door: { x: number; y: number; w: number; bottom: number }) {
  const L = 54, R = width - 54, wall = 232, ground = height - 150
  const c = width / 2
  const steps = [[190, 60], [280, 103], [370, 146], [460, 189]]
  const crown = `M${L} ${ground}V${wall}H${c - 460}` + [...steps].reverse().map(([half, y]) => `H${c - half}V${y}`).join('') + steps.map(([half], i) => `H${c + half}V${steps[i + 1]?.[1] ?? wall}`).join('') + `H${R}V${ground}z`
  const pillar = (x: number) => {
    const w = 84, top = wall + 74, bottom = ground - 26, count = Math.max(3, Math.round((bottom - top) / 150)), step = (bottom - top) / count
    return `<path d="M${x} ${top}h${w}V${bottom}h${-w}z" fill="${tone.main}"/><path d="M${x + 7} ${top + 7}h${w - 14}V${bottom - 7}h${-(w - 14)}z" fill="none" stroke="${tone.gold}" stroke-width="3"/>`
      + Array.from({ length: count }, (_, i) => {
        const cy = top + step * (i + 0.5)
        return i % 2 ? `<circle cx="${x + w / 2}" cy="${n(cy)}" r="29" fill="${PLASTER}"/><circle cx="${x + w / 2}" cy="${n(cy)}" r="21" fill="${tone.gold}"/><circle cx="${x + w / 2}" cy="${n(cy)}" r="13" fill="${PLASTER}"/><circle cx="${x + w / 2}" cy="${n(cy)}" r="6" fill="${tone.accent}"/>`
          : diamond(x + w / 2, cy, 30, 52, tone.gold) + diamond(x + w / 2, cy, 20, 36, tone.main) + diamond(x + w / 2, cy, 10, 18, PLASTER)
      }).join('')
  }
  let relief = ''
  for (let y = 30, row = 0; y < height; y += 60, row += 1) for (let x = row % 2 ? 0 : 30; x <= width; x += 60) relief += `M${x} ${y - 13}l10 13-10 13-10-13z`
  return svg(width, height, `<path d="M0 0h${width}v${height}H0z" fill="${tone.deep}"/><path d="${relief}" fill="${tone.gold}" opacity=".13"/>`
    + `<path d="${crown}" fill="${PLASTER}"/><path d="M${c - 150} 76h300v8h-300z" fill="${tone.accent}"/>${triangles(c - 150, 92, 300, 30, 26, [tone.main, tone.gold])}${triangles(c - 252, 135 + 14, 504, 36, 30, [tone.accent, tone.main])}`
    + `<path d="M${L} ${wall + 14}h${R - L}v7H${L}z" fill="${tone.main}"/>${triangles(L + 6, wall + 28, 250, 31, 28, [tone.main, tone.gold], true)}${triangles(R - 256, wall + 28, 250, 31, 28, [tone.main, tone.gold], true)}`
    + pillar(L + 14) + pillar(R - 98)
    + `<path d="${archTop(door.x - 26, door.y - 26, door.w + 52, door.bottom)}" fill="${tone.main}"/><path d="${archTop(door.x - 14, door.y - 14, door.w + 28, door.bottom)}" fill="${tone.gold}"/><path d="${archTop(door.x, door.y, door.w, door.bottom)}" fill="#FFFDF7"/>`
    // The mastaba, the bench along the front of the house.
    + `<path d="M0 ${ground}h${width}v14H0z" fill="${tone.gold}"/><path d="M${L - 26} ${ground - 30}h146v30h-146zM${R - 120} ${ground - 30}h146v30h-146z" fill="#E7D8B8"/>`)
}

/** الطبق: a palm-mat border and the round woven plate. */
export function matArt(width: number, height: number, tone: Tone, plate: { cy: number; inner: number; outer: number }) {
  const band = (inset: number, size: number, fills: string[], fill: string) => {
    const w = width - inset * 2, h = height - inset * 2
    return `<path d="M${inset} ${inset}h${w}v${n(h)}h${-w}z" fill="${fill}"/>${triangles(inset, inset, w, 40, size, fills, true)}${triangles(inset, height - inset - size, w, 40, size, fills)}${trianglesDown(inset, inset, h, 40, size, fills)}${trianglesDown(width - inset - size, inset, h, 40, size, fills, true)}`
  }
  const corner = (x: number, y: number) => diamond(x, y, 26, 26, tone.main) + diamond(x, y, 15, 15, tone.gold) + diamond(x, y, 6, 6, PLASTER)
  const i = 106
  return svg(width, height, band(0, 32, [tone.main], tone.gold) + band(34, 22, [PLASTER], tone.deep) + band(60, 18, [tone.accent, tone.main], PLASTER)
    + `<path d="M88 88h${width - 176}v${n(height - 176)}H88z" fill="#FFFBF1" stroke="${tone.main}" stroke-width="4"/><path d="M${i} ${i}h${width - i * 2}v${n(height - i * 2)}H${i}z" fill="none" stroke="${tone.gold}" stroke-width="2.500"/>`
    + corner(i, i) + corner(width - i, i) + corner(i, height - i) + corner(width - i, height - i)
    + tabaq(width / 2, plate.cy, plate.inner, plate.outer, tone))
}

/** Evening over the river: the sky behind the words of the third design. */
export function nightArt(width: number, height: number, tone: Tone, festive: boolean) {
  const stars = Array.from({ length: 46 }, (_, i) => `<circle cx="${(i * 397 + 61) % width}" cy="${n(130 + (i * 211) % (height * 0.62))}" r="${i % 5 ? 2.200 : 4}" opacity="${i % 3 ? 0.4 : 0.75}"/>`).join('')
  const flags = Array.from({ length: 18 }, (_, i) => { const x = i * 62 - 8, y = 44 + Math.sin(i / 2.700) * 20; return `<path d="M${x} ${n(y)}h48l-24 38z" fill="${[tone.gold, '#C4602B', PLASTER][i % 3]}"/>` }).join('')
  return svg(width, height, `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tone.night}"/><stop offset=".62" stop-color="${tone.deep}"/><stop offset="1" stop-color="${tone.main}"/></linearGradient></defs><path d="M0 0h${width}v${height}H0z" fill="url(#g)"/><g fill="${PLASTER}">${stars}</g>`
    + (festive ? `<path d="M-10 46Q270 90 540 46T1090 46" fill="none" stroke="${PLASTER}" stroke-width="4"/>${flags}` : ''))
}

/** العزاء: nothing but a quiet frame and two palm branches laid down. */
export function mourningArt(width: number, height: number) {
  const a = 40, s = 34
  const frame = (d: number) => `M${a + d + s} ${a + d}H${width - a - d - s}v${s}h${s}V${n(height - a - d - s)}h${-s}v${s}H${a + d + s}v${-s}h${-s}V${a + d + s}h${s}z`
  return svg(width, height, `<path d="M0 0h${width}v${height}H0z" fill="#EFEBE0"/><path d="${frame(0)}" fill="#FBF9F3" stroke="#46545C" stroke-width="5"/><path d="${frame(16)}" fill="none" stroke="#A89A7C" stroke-width="2"/>`
    + frond(width / 2, 262, 205, 210, '#6F7F76') + frond(width / 2, 262, -25, 210, '#6F7F76') + `<circle cx="${width / 2}" cy="262" r="8" fill="#46545C"/>`)
}
