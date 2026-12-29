import { seedOf } from '../lib/heritage'
import { Portrait } from './Heritage'

const palettes = [
  { wall: '#FFFAF0', trim: '#C4602B', second: '#14506E' },
  { wall: '#E9B04A', trim: '#FFFAF0', second: '#A1481A' },
  { wall: '#C4602B', trim: '#FFFAF0', second: '#E9B04A' },
  { wall: '#2E7FA0', trim: '#FFFAF0', second: '#E9B04A' },
  { wall: '#F3D9B4', trim: '#14506E', second: '#C4602B' },
  { wall: '#5E8F63', trim: '#FFFAF0', second: '#E9B04A' },
]

function Relief({ kind, x, y, width, trim, second }: { kind: number; x: number; y: number; width: number; trim: string; second: string }) {
  const count = Math.floor(width / 10)
  const start = x + (width - count * 10) / 2
  const cells = Array.from({ length: count }, (_, index) => start + index * 10)
  if (kind === 0) return <g>{cells.map((cx, i) => <path key={cx} d={`M${cx + 1} ${y + 8}l4 -8l4 8Z`} fill={i % 2 ? second : trim} />)}</g>
  if (kind === 1) return <g>{cells.map((cx, i) => <g key={cx}><circle cx={cx + 5} cy={y + 4} r="3.800" fill={i % 2 ? second : trim} /><circle cx={cx + 5} cy={y + 4} r="1.500" fill={i % 2 ? trim : second} /></g>)}</g>
  if (kind === 2) return <g>{cells.map((cx, i) => <path key={cx} d={`M${cx + 5} ${y - 0.5}l4.500 4.500l-4.500 4.500l-4.500 -4.500Z`} fill={i % 2 ? second : trim} />)}</g>
  return <path d={`M${start} ${y + 7}${cells.map(() => 'l5 -6l5 6').join('')}`} fill="none" stroke={trim} strokeWidth="2.400" strokeLinejoin="round" />
}

type Props = {
  householdId: string
  husbandId: string
  title: string
  husbandName: string
  subtitle: string
  onOpen: () => void
}

/** The house drawing alone. Colours and reliefs come from the key, so a house never changes. */
export function HousePicture({ seedKey }: { seedKey: string }) {
  const seed = seedOf(seedKey)
  const { wall, trim, second } = palettes[seed % palettes.length]
  const relief = (seed >> 3) % 4
  const side = (seed >> 5) % 4
  const crown = (seed >> 7) % 3
  const gate = crown === 0
    ? 'M42 112V34h9V26h9V18h40V26h9V34h9V112Z'
    : crown === 1
      ? 'M42 112V30h10V22h8V30h12V18h16V30h12V22h8V30h10V112Z'
      : 'M42 112V32Q42 26 50 26H60Q62 14 80 14T100 26H110Q118 26 118 32V112Z'
  return (
    <svg viewBox="0 0 160 112" aria-hidden="true" focusable="false">
      <path d="M10 112V52H150V112Z" fill={wall} />
      <path d="M10 52H42V57H10ZM118 52H150V57H118Z" fill={trim} />
      <path d={gate} fill={wall} />
      <path d="M42 112V40h2.500V112ZM115.500 112V40H118V112Z" fill={second} opacity=".55" />
      <Relief kind={relief} x={52} y={37} width={56} trim={trim} second={second} />
      <Relief kind={side} x={12} y={64} width={28} trim={trim} second={second} />
      <Relief kind={side} x={120} y={64} width={28} trim={trim} second={second} />
      <path d="M20 96V86a6 6 0 0 1 12 0V96ZM128 96V86a6 6 0 0 1 12 0V96Z" fill={second} />
      <path d="M57 112V74a23 23 0 0 1 46 0V112Z" fill={trim} />
    </svg>
  )
}

/** A family drawn as its own Nubian house. */
export default function HouseCard({ householdId, husbandId, title, husbandName, subtitle, onOpen }: Props) {
  return (
    <button className="house-card" type="button" data-person-id={husbandId} data-person-name={husbandName} onClick={onOpen}>
      <span className="house-picture">
        <HousePicture seedKey={householdId} />
        <Portrait gender="male" name={husbandName} className="house-door" />
      </span>
      <span className="house-copy"><strong>{title}</strong><small>{subtitle}</small></span>
    </button>
  )
}
