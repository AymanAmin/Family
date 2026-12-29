import { useEffect, useState } from 'react'

type HouseProps = { x: number; w: number; h: number; wall: string; door: string; trim: string; plates?: boolean }

const GROUND = 128

function Triangles({ x, y, count, size, fill }: { x: number; y: number; count: number; size: number; fill: string }) {
  let d = ''
  for (let index = 0; index < count; index += 1) {
    d += `M${x + index * size} ${y + size * 0.8}l${size / 2} ${-size * 0.8}l${size / 2} ${size * 0.8}Z`
  }
  return <path d={d} fill={fill} />
}

/** A mud-brick house with the stepped, decorated gateway (bawaba) that marks Nubian villages. */
export function House({ x, w, h, wall, door, trim, plates = false }: HouseProps) {
  const top = GROUND - h
  const gate = w * 0.46
  const left = x + (w - gate) / 2
  const step = gate / 7
  const rise = h * 0.11
  const gateTop = top - rise * 3
  const doorWidth = gate * 0.42
  const doorX = left + (gate - doorWidth) / 2
  const doorHeight = h * 0.56
  const triangles = Math.max(3, Math.round(gate / 9))
  return (
    <g>
      <path d={`M${x} ${GROUND}V${top}H${x + w}V${GROUND}Z`} fill={wall} />
      <path d={`M${left} ${GROUND}V${gateTop + rise * 2}h${step}v${-rise}h${step}v${-rise}h${gate - step * 4}v${rise}h${step}v${rise}h${step}V${GROUND}Z`} fill={wall} />
      <path d={`M${left} ${GROUND}V${gateTop + rise * 2}h3V${GROUND}ZM${left + gate - 3} ${GROUND}V${gateTop + rise * 2}h3V${GROUND}Z`} fill={trim} opacity=".55" />
      <Triangles x={left + (gate - triangles * 7) / 2} y={gateTop + rise * 1.25} count={triangles} size={7} fill={trim} />
      <path d={`M${doorX} ${GROUND}V${GROUND - doorHeight + doorWidth / 2}a${doorWidth / 2} ${doorWidth / 2} 0 0 1 ${doorWidth} 0V${GROUND}Z`} fill={door} />
      <Triangles x={x + 4} y={top + 6} count={Math.floor(((w - gate) / 2 - 6) / 6)} size={6} fill={trim} />
      <Triangles x={left + gate + 3} y={top + 6} count={Math.floor(((w - gate) / 2 - 6) / 6)} size={6} fill={trim} />
      {plates && [x + (w - gate) / 4, x + w - (w - gate) / 4].map((cx) => (
        <g key={cx}><circle cx={cx} cy={top + h * 0.52} r="5" fill={trim} /><circle cx={cx} cy={top + h * 0.52} r="2.2" fill={wall} /></g>
      ))}
    </g>
  )
}

export function Palm({ x, height, delay }: { x: number; height: number; delay: number }) {
  const top = GROUND - height
  return (
    <g className="scene-palm" style={{ transformOrigin: `${x}px ${GROUND}px`, animationDelay: `${delay}s` }}>
      <path d={`M${x} ${GROUND}q5 ${-height / 2} 0 ${-height}`} fill="none" stroke="#6E3B1E" strokeWidth="4.5" strokeLinecap="round" />
      <g className="scene-fronds" style={{ transformOrigin: `${x}px ${top}px`, animationDelay: `${delay}s` }} fill="none" stroke="#3E8A57" strokeWidth="4.5" strokeLinecap="round">
        <path d={`M${x} ${top}q-9 -13 -25 -5M${x} ${top}q9 -13 25 -5M${x} ${top}q-15 -4 -24 12M${x} ${top}q15 -4 24 12M${x} ${top}q-5 -15 -14 -18M${x} ${top}q5 -15 14 -18`} />
        <path d={`M${x - 5} ${top + 3}v7M${x + 5} ${top + 3}v7`} stroke="#C4602B" strokeWidth="4" />
      </g>
    </g>
  )
}

const wave = (y: number, amplitude: number) => {
  let d = `M-160 ${y}`
  for (let x = -160; x < 1360; x += 80) d += `q20 ${-amplitude} 40 0t40 0`
  return `${d}V190H-160Z`
}

/** Decorative village on the Nile for the home header. Motion is CSS only and stops for reduced-motion users. */
type Phase = 'dawn' | 'day' | 'sunset' | 'night'

function currentPhase(): Phase {
  const hour = new Date().getHours()
  if (hour >= 5 && hour < 8) return 'dawn'
  if (hour >= 8 && hour < 16) return 'day'
  if (hour >= 16 && hour < 19) return 'sunset'
  return 'night'
}

const stars = [[40, 30], [118, 12], [210, 40], [300, 16], [392, 36], [470, 10], [560, 30], [610, 8], [742, 20], [800, 44], [880, 14], [960, 34], [1050, 10], [1140, 38]]

export default function NubianScene({ phase: fixedPhase }: { phase?: Phase }) {
  const [phase, setPhase] = useState<Phase>(fixedPhase ?? currentPhase)
  useEffect(() => {
    if (fixedPhase) return
    const timer = window.setInterval(() => setPhase(currentPhase()), 5 * 60 * 1000)
    return () => window.clearInterval(timer)
  }, [fixedPhase])

  return (
    <svg className={`nubian-scene phase-${phase}`} viewBox="0 0 1200 160" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      {phase === 'night'
        ? <g className="scene-sun"><path d="M676 24a26 26 0 1 0 20 42 21 21 0 0 1 -20 -42Z" fill="#FFFAF0" /></g>
        : <circle className="scene-sun" cx="668" cy={phase === 'day' ? 50 : 72} r={phase === 'day' ? 28 : 36} fill={phase === 'sunset' ? '#F2A541' : '#F0BC5A'} />}
      {phase === 'night' && <g className="scene-stars" fill="#FFFAF0">{stars.map(([x, y], index) => <circle key={x} cx={x} cy={y} r={index % 3 ? 1.5 : 2.3} />)}</g>}
      <path className="scene-hills" d="M0 128V104q120 -26 260 -8t270 -10q150 -24 290 4t380 -6V128Z" fill="#1B6284" />
      <g className="scene-birds" fill="none" stroke="#FFFAF0" strokeWidth="2.2" strokeLinecap="round"><path d="M520 26q5 -6 9 0q4 -6 9 0M548 38q4 -5 7 0q3 -5 7 0M498 42q3 -4 6 0q3 -4 6 0" /></g>
      <Palm x={92} height={74} delay={-1} />
      <House x={120} w={120} h={46} wall="#FFFAF0" door="#14506E" trim="#C4602B" plates />
      <House x={262} w={96} h={40} wall="#E9B04A" door="#A1481A" trim="#FFFAF0" />
      <Palm x={384} height={66} delay={-2.4} />
      <Palm x={428} height={78} delay={-0.6} />
      <House x={448} w={112} h={48} wall="#FFFAF0" door="#C4602B" trim="#1F6F8F" plates />
      <House x={574} w={92} h={40} wall="#C4602B" door="#FFFAF0" trim="#E9B04A" />
      <Palm x={690} height={70} delay={-3.2} />
      <House x={708} w={104} h={44} wall="#E9B04A" door="#14506E" trim="#A1481A" plates />
      <Palm x={838} height={62} delay={-1.8} />
      <House x={862} w={118} h={47} wall="#FFFAF0" door="#A1481A" trim="#1F6F8F" plates />
      <House x={1000} w={90} h={38} wall="#C4602B" door="#FFFAF0" trim="#E9B04A" />
      <Palm x={1116} height={76} delay={-2} />
      <path className="scene-wave scene-wave-back" d={wave(131, 7)} fill="#2F8DB0" />
      <g className="scene-boat">
        <path d="M600 112V74q20 14 26 34Z" fill="#FFFAF0" /><path d="M597 112V70" stroke="#6E3B1E" strokeWidth="2.5" />
        <path d="M578 118h46q-5 14 -13 14h-21q-8 0 -12 -14Z" fill="#6E3B1E" />
      </g>
      <path className="scene-wave scene-wave-front" d={wave(141, 8)} />
    </svg>
  )
}
