/**
 * Hand-drawn icon family of the Nubian Nile: gates, palms, woven plates, the daluka drum,
 * the jirtig crescent. 32px grid; ".hi-a" marks the accent shape, coloured in CSS.
 */
const palm = (x: number, y: number, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 15c.9-5 .9-10 .2-15"/><path d="M.2 0C-3.600-5-8.600-4.500-11.300-1M.2 0C4-5 9-4.500 11.900-1M.2 0c-5-1-8.500 1.500-9.300 6M.2 0c5-1 8.500 1.500 9.700 6M.2 0C-.6-5-3.600-8-6.600-8.500M.2 0C1-5 3.800-8 6.900-8.500"/><circle class="hi-a" cx="-2.500" cy="3.600" r="1.700"/><circle class="hi-a" cx="3" cy="3.600" r="1.700"/></g>`

const bodies = {
  home: '<path d="M4 27V15h4v-3h4V9h8v3h4v3h4v12z"/><path class="hi-a" d="M12 27v-5.500a4 4 0 0 1 8 0V27z"/><path class="hi-f" d="m13.800 14.800 2.200-3.300 2.200 3.300z"/>',
  families: `<path d="M2.500 27V17.500h3.500V15h3v-2.500h6V15h3v2.500h3.500V27z"/><path class="hi-a" d="M9 27v-4a3 3 0 0 1 6 0v4z"/><g transform="translate(26 13.500) scale(.56)"><path stroke-width="3.300" d="M0 24c1-8 1-16 .2-24M.2 0C-3-5-7-4.500-9-1M.2 0C3.500-5 7-4.500 9-1M.2 0C-4-.5-6.500 2-7 6M.2 0c4-.5 6.500 2 7 6"/></g>`,
  people: '<path class="hi-a" d="M5.500 10.500C5.500 6.500 8 4.500 10.800 4.500s5.200 2 5.200 6c-3.200 1.400-7.300 1.400-10.500 0z"/><path d="M7 11.500v2a3.800 3.800 0 0 0 7.600 0v-2M3 27c.3-5 2.800-7.500 7.600-7.500 1.500 0 2.800.25 3.900.75"/><path d="M17.500 27c0-4 .4-6.300 1.500-8.700V14.500a4.700 4.700 0 0 1 9.400 0V18c1.200 2.200 1.900 5 1.900 9z"/><path class="hi-f" d="M21.200 14.900a2.500 2.900 0 1 0 5 0 2.500 2.900 0 1 0-5 0z"/>',
  person: '<path class="hi-a" d="M9.500 11c0-5 3-7.500 6.500-7.500S22.500 6 22.500 11c-4 1.700-9 1.700-13 0z"/><path d="M11 12v2.500a5 5 0 0 0 10 0V12M6 28c.4-5.500 3.600-8 10-8s9.600 2.500 10 8"/><path d="m13.500 20.500 2.500 4 2.500-4"/>',
  ancestors: '<path class="hi-a" d="M8 10.500C8 5.800 10.700 3.500 14 3.500s6 2.300 6 7c-3.600 1.600-8.400 1.600-12 0z"/><path d="M9.300 11.700v2.500c0 4 1.900 6.800 4.700 6.800s4.700-2.800 4.700-6.800v-2.500M10.500 16.200c2.200-1.200 4.800-1.200 7 0M4.500 28c.2-4 2-6.500 5-7.600M23.500 28c-.2-4-2-6.500-5-7.600M28 28V13.500c0-3.500-4.500-3.500-4.500-.4"/>',
  tree: palm(15.800, 13),
  sections: '<circle cx="16" cy="16" r="12"/><circle cx="16" cy="16" r="8" stroke-dasharray="3.300 2.980"/><circle class="hi-a" cx="16" cy="16" r="3.600"/>',
  area: '<path class="hi-a" d="M5 13.500h6v8H5z"/><path d="M11 13.500 25 6v23l-14-7.500zM5 13.500h6v8H5zM8 21.500l1.500 6.500h4l-1.500-6M28.500 14.500v6"/>',
  news: '<path d="M7 8.500c0 6 5 7.500 5 12V25c0 2.300 8 2.300 8 0v-4.500c0-4.500 5-6 5-12"/><ellipse class="hi-a" cx="16" cy="8.200" rx="9" ry="3.500"/><path d="m9.500 13.800 2.200 2.200 2.200-2.200L16 16l2.100-2.200 2.200 2.200 2.200-2.200"/>',
  kinship: '<path d="M3.500 27v-8.500a4.500 4.500 0 0 1 9 0V27zM19.500 27v-8.500a4.500 4.500 0 0 1 9 0V27z"/><path d="M8 10.500C9.500 5.500 22.500 5.500 24 10.500"/><path class="hi-a" d="m16 3.200 3.300 3.500L16 10.200l-3.300-3.500z"/><path d="M12.500 27h7"/>',
  search: '<circle cx="13.500" cy="13.500" r="9"/><path d="m20.200 20.200 7.300 7.300"/><path class="hi-a" d="m9.500 17 4-7.200 4 7.200z"/>',
  add: '<path d="M5.500 27.500V15.500a10.500 10.500 0 0 1 21 0v12z"/><path d="M16 12.500v10M11 17.500h10"/>',
  fresh: '<path class="hi-a" d="M8.500 20a7.500 7.500 0 0 1 15 0z"/><path d="M16 4.500v4M5.500 9.500l2.800 2.800M26.500 9.500l-2.800 2.800M2.500 20h27M5 25c2.200-1.600 4.400-1.600 6.600 0s4.400 1.600 6.600 0 4.400-1.600 6.600 0"/>',
  help: '<path d="M5.500 27.500V15.500a10.500 10.500 0 0 1 21 0v12z"/><path d="M12.600 13.800c0-4.400 6.900-4.400 6.900-.2 0 2.700-3.500 2.900-3.500 5.700"/><circle class="hi-a" cx="16" cy="23.200" r="1.700"/>',
  account: '<path d="M4.500 28V15.500a11.500 11.500 0 0 1 23 0V28z"/><path class="hi-a" d="M11.500 13.200c0-3.300 2-5 4.500-5s4.500 1.700 4.500 5c-2.700 1.100-6.300 1.100-9 0z"/><path d="M12.700 14.200v1.300a3.300 3.300 0 0 0 6.600 0v-1.300M9 28c.3-4.500 2.500-6.500 7-6.500s6.700 2 7 6.500"/>',
  // The jabana, the clay coffee pot offered to guests.
  thanks: '<path class="hi-a" d="M7 21.500a7.500 7.500 0 1 0 15 0c0-3.600-3-5-4.500-7.500h-6C10 16.500 7 17.900 7 21.500z"/><path d="M12 14V6.500h5V14M11 6.500h7M14.500 3.500v3M17.200 9.500 25 6M22 20c5 .5 6-6 1.500-7.500-2-.6-4 .3-5.300 1.700M9.500 22l2-2.200 2 2.200 2-2.200 2 2.200 2-2.200"/>',
  share: '<path d="M16 20V5M10.500 10 16 4.500 21.500 10"/><path d="M7 15.500V26h18V15.500"/>',
  wedding: '<path class="hi-a" d="M9.500 4.500a7 7 0 0 0 13 0 8.200 8.200 0 1 1-13 0z"/><path class="hi-r" d="M3 20.500c8-3.600 18-3.600 26 0v5.200c-8-3.600-18-3.600-26 0z"/>',
  birth: '<path d="M4.500 16.500h23c0 6.200-4.200 10-11.500 10s-11.500-3.800-11.500-10zM4.500 16.500 16 4l11.500 12.500"/><circle class="hi-a" cx="12" cy="13.800" r="2.900"/><path d="m9.500 20.500 2.200 2.200 2.200-2.200 2.200 2.200 2.200-2.200 2.200 2.200 2.200-2.200"/>',
  graduation: '<path class="hi-a" d="M2.500 12.500 16 6l13.500 6.500L16 19z"/><path d="M8 15.500V22c5 3.600 11 3.600 16 0v-6.500M28 13.500V21"/>',
  death: '<path class="hi-a" d="M16 14.500C12.300 11.300 8.200 10.700 4.500 11.700V6c3.700-1 7.800-.4 11.500 2.800C19.700 5.600 23.800 5 27.500 6v5.700c-3.700-1-7.800-.4-11.500 2.800z"/><path d="M16 8.800v5.700M8.500 27.500 23 14.800M23.500 27.500 9 14.800"/>',
} as const

export type HeritageIconName = keyof typeof bodies

export const heritageSvg = (name: HeritageIconName) =>
  `<svg class="hi" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${bodies[name]}</svg>`

export const eventIcon = (type: string): HeritageIconName =>
  type === 'memory' ? 'thanks' : type === 'community' ? 'area' : type === 'naming' ? 'birth' : type === 'wedding' || type === 'birth' || type === 'graduation' || type === 'death' ? type : 'news'

export function seedOf(value: string): number {
  let hash = 7
  for (const char of value) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return hash
}

const toubs = [['#C4602B', '#E9B04A'], ['#1F6F8F', '#BFE0EC'], ['#8A3B5C', '#F0C5D3'], ['#2F6B41', '#CFE6C9'], ['#E9B04A', '#C4602B']]
const walls = ['#D8E8EF', '#F6E3C2', '#F3D9CB', '#DDEBD9']

/** Portrait shown when a person has no photo: turban and jalabiya, or toub. */
export function portraitSvg(gender: string | null | undefined, name: string): string {
  const seed = seedOf(name)
  const wall = walls[seed % walls.length]
  const skin = ['#7A4A2C', '#8B5636', '#6A3F26'][seed % 3]
  const [toub, trim] = toubs[seed % toubs.length]
  const figure = gender === 'female'
    ? `<path d="M10 72c0-16 5-22 8-28 0-18 6-27 14-27s14 9 14 27c3 6 8 12 8 28z" fill="${toub}"/><path d="M46 44c3 6 8 12 8 28H40c4-9 5-18 6-28z" fill="${trim}" opacity=".85"/><ellipse cx="32" cy="35" rx="8.500" ry="10" fill="${skin}"/><path d="M23.500 33c0-8 4-11 8.500-11s8.500 3 8.500 11c-2-5-5-6.500-8.500-6.500S25.500 28 23.500 33z" fill="#2A1A12"/>`
    : gender === 'male'
      ? `<path d="M8 72c1-15 9-20 24-20s23 5 24 20z" fill="#FFFDF6"/><path d="m26 52 6 10 6-10-6 3z" fill="#E4DCC8"/><path d="M27.500 46h9v7c-3 3-6 3-9 0z" fill="${skin}"/><ellipse cx="32" cy="37" rx="9.500" ry="11.500" fill="${skin}"/><path d="M19 31c-1-11 6-17 13-17s14 6 13 17c-8 3.500-18 3.500-26 0z" fill="#FFFDF6"/><path d="M20 27c8-1 17-4 22-9M19.500 31c9 0 19-3 25-8" fill="none" stroke="#D9CFB8" stroke-width="1.800" stroke-linecap="round"/>`
      : `<circle cx="32" cy="34" r="11" fill="${skin}"/><path d="M9 72c1-15 9-21 23-21s22 6 23 21z" fill="${toub}"/>`
  return `<svg class="portrait" viewBox="0 0 64 72" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false"><path d="M0 0h64v72H0z" fill="${wall}"/><path d="m4 9 5-7 5 7zM16 9l5-7 5 7zM28 9l5-7 5 7zM40 9l5-7 5 7zM52 9l5-7 5 7z" fill="${seed % 2 ? '#C4602B' : '#14506E'}" opacity=".28"/>${figure}</svg>`
}
