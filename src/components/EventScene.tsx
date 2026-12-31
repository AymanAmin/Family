import { House, Palm } from './NubianScene'

const SKIN = '#7A4A2C'

export function Man({ x, groom = false, cap = false }: { x: number; groom?: boolean; cap?: boolean }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <path d="M-15 146c1-26 4-40 7-46h16c3 6 6 20 7 46Z" fill="#FFFDF6" />
      <path d="m-3.500 100 3.500 9 3.500 -9Z" fill="#E4DCC8" />
      <ellipse cx="0" cy="88" rx="7.500" ry="9" fill={SKIN} />
      {cap
        ? <g><path d="m-15 80 15 -7 15 7 -15 7Z" fill="#1A2A33" /><path d="M-8 82v5q8 4 16 0v-5" fill="#1A2A33" /><path d="M13 81v10" stroke="#E9B04A" strokeWidth="2" /></g>
        : <path d="M-10.500 84c-1-9 4-13.500 10.500-13.500S11.500 75 10.500 84c-6 2.600-15 2.600-21 0Z" fill={groom ? '#A8322C' : '#FFFDF6'} />}
      {groom && <path d="M-4.500 73a4.800 4.800 0 0 0 9 0a5.600 5.600 0 1 1 -9 0Z" fill="#E9B04A" />}
    </g>
  )
}

export function Woman({ x, toub, trim }: { x: number; toub: string; trim: string }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <path d="M-17 146c0-22 5-34 8-42 0-20 3-28 9-28s9 8 9 28c3 8 8 20 8 42Z" fill={toub} />
      <path d="M9 104c3 8 8 20 8 42H6c3-14 4-28 3-42Z" fill={trim} />
      <ellipse cx="0" cy="90" rx="5.800" ry="7.200" fill={SKIN} />
      <path d="M-5.800 88q1-6 5.800-6t5.800 6q-2-3-5.800-3t-5.800 3Z" fill="#2A1A12" />
    </g>
  )
}

const Bunting = () => <g>{Array.from({ length: 12 }, (_, i) => <path key={i} d={`M${i * 28 - 4} ${14 + Math.sin(i / 1.9) * 5}h22l-11 15Z`} fill={['#E9B04A', '#C4602B', '#FFFAF0'][i % 3]} />)}<path d="M-6 14Q80 24 160 13T330 14" fill="none" stroke="#FFFAF0" strokeWidth="1.500" /></g>

export function Daluka({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M-26 0c0 20 15 24 15 40v10c0 7 22 7 22 0V40C11 24 26 20 26 0Z" fill="#A1481A" />
      <path d="m-19 14 6 6 6-6 7 6 6-6 6 6 6-6" fill="none" stroke="#FFFAF0" strokeWidth="3" strokeLinejoin="round" />
      <ellipse cx="0" cy="0" rx="26" ry="9" fill="#FFFAF0" /><ellipse cx="0" cy="0" rx="26" ry="9" fill="none" stroke="#6E3B1E" strokeWidth="3" />
    </g>
  )
}

const skies: Record<string, [string, string]> = {
  wedding: ['#4B1E2B', '#C4602B'],
  birth: ['#3A8FB1', '#F3D5A2'],
  graduation: ['#14506E', '#5FB0CB'],
  death: ['#33444D', '#7C8C93'],
  general: ['#1F6F8F', '#F0C988'],
  community: ['#2C7FA0', '#D7EAF0'],
}

const kindOf = (type: string) => type === 'naming' ? 'birth' : type in skies ? type : 'general'

/** Newspaper picture for a story, drawn from village life. Decorative: the kicker names the occasion. */
export default function EventScene({ type }: { type: string }) {
  const kind = kindOf(type)
  const [top, bottom] = skies[kind]
  const id = `sky-${kind}`
  return (
    <svg className={`event-scene scene-${kind}`} viewBox="0 0 320 160" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={top} /><stop offset="1" stopColor={bottom} /></linearGradient></defs>
      <path d="M0 0h320v160H0Z" fill={`url(#${id})`} />

      {kind === 'wedding' && <>
        <Bunting />
        <House x={14} w={104} h={48} wall="#FFFAF0" door="#14506E" trim="#C4602B" plates /><House x={206} w={100} h={46} wall="#E9B04A" door="#A1481A" trim="#FFFAF0" plates />
        <path d="M0 128h320v32H0Z" fill="#7A3A22" />
        <Man x={144} groom /><Woman x={180} toub="#C22F2B" trim="#E9B04A" />
        <Daluka x={248} y={112} scale={0.62} /><Woman x={286} toub="#1F6F8F" trim="#BFE0EC" /><Man x={52} />
      </>}

      {kind === 'birth' && <>
        <circle cx="236" cy="58" r="26" fill="#F0BC5A" />
        <House x={18} w={118} h={50} wall="#FFFAF0" door="#C4602B" trim="#1F6F8F" plates />
        <Palm x={176} height={92} delay={-1} /><Palm x={286} height={88} delay={-2.500} />
        <path d="M0 128h320v32H0Z" fill="#C98A52" />
        <path d="M181 62 212 104M282 66 252 104" stroke="#6E3B1E" strokeWidth="2.500" />
        <g className="scene-cradle"><path d="M204 102h56c0 17-10 24-28 24s-28-7-28-24Z" fill="#C4602B" /><path d="m210 110 6 6 6-6 6 6 6-6 6 6 6-6 6 6" fill="none" stroke="#FFFAF0" strokeWidth="2.500" /><circle cx="222" cy="98" r="7" fill={SKIN} /><path d="M228 102c2-8 24-8 26 0Z" fill="#FFFAF0" /></g>
        <Woman x={156} toub="#2F6B41" trim="#E9B04A" />
      </>}

      {kind === 'graduation' && <>
        <Bunting />
        <House x={90} w={140} h={56} wall="#E9B04A" door="#14506E" trim="#FFFAF0" plates />
        <Palm x={48} height={84} delay={-1} /><Palm x={274} height={90} delay={-2} />
        <path d="M0 128h320v32H0Z" fill="#B9773F" />
        <Man x={132} cap /><Woman x={190} toub="#8A3B5C" trim="#F0C5D3" />
        <path d="M150 112l14 -5" stroke="#FFFAF0" strokeWidth="6" strokeLinecap="round" />
      </>}

      {kind === 'death' && <>
        <path d="M236 28a17 17 0 1 0 13 28 14 14 0 0 1 -13 -28Z" fill="#E6ECEE" />
        <path d="M0 118q80 -24 160 -8t160 -6v30H0Z" fill="#4E5F68" />
        <Palm x={66} height={96} delay={-2} />
        <path d="M0 128q20 -6 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0v32H0Z" fill="#26353D" />
        <g transform="translate(176 92)"><path d="M0 12C-12 2-26 0-40 3V-14c14-3 28-1 40 9C12-15 26-17 40-14V3C26 0 12 2 0 12Z" fill="#F4EEDF" /><path d="M0 -5v17" stroke="#8C7A55" strokeWidth="1.500" /><path d="M-24 42 22 6M24 42-22 6" stroke="#8C6A3F" strokeWidth="5" strokeLinecap="round" /></g>
      </>}

      {kind === 'community' && <>
        <path d="M0 108q60 -30 120 -14t110 -10 90 6v40H0Z" fill="#C9A56B" />
        <House x={6} w={76} h={36} wall="#E9B04A" door="#A1481A" trim="#FFFAF0" /><House x={96} w={132} h={56} wall="#FFFAF0" door="#14506E" trim="#C4602B" plates /><House x={242} w={74} h={34} wall="#C4602B" door="#FFFAF0" trim="#E9B04A" />
        <Palm x={90} height={84} delay={-1} /><Palm x={236} height={90} delay={-2} />
        <path d="M0 128h320v32H0Z" fill="#B9773F" /><path d="M0 140h320v14H0Z" fill="#8A5A33" /><path d="M6 147h308" stroke="#F0DDB8" strokeWidth="2.500" strokeDasharray="16 12" />
      </>}

      {kind === 'general' && <>
        <circle cx="66" cy="56" r="24" fill="#F0BC5A" />
        <House x={176} w={120} h={50} wall="#FFFAF0" door="#C4602B" trim="#1F6F8F" plates /><House x={16} w={92} h={40} wall="#C4602B" door="#FFFAF0" trim="#E9B04A" />
        <Palm x={308} height={80} delay={-1} />
        <path d="M0 128h320v32H0Z" fill="#B9773F" />
        <Man x={116} /><Daluka x={158} y={100} scale={0.92} />
        <path className="scene-sound" d="M190 88q8 10 0 20M200 80q14 18 0 36M126 78" fill="none" stroke="#FFFAF0" strokeWidth="3" strokeLinecap="round" />
      </>}
    </svg>
  )
}
