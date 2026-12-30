import { useEffect, useState } from 'react'
import { arabicCount } from '../lib/arabicText'
import { countFor, react, reacted } from '../lib/reactions'

const words: Record<string, string> = { death: 'أحسن الله عزاءكم', wedding: 'مبروك', birth: 'مبروك', naming: 'مبروك', graduation: 'مبروك', memory: 'جزاكم الله خيرًا', community: 'خبر مهم' }
const others = (count: number) => arabicCount(count, { one: 'شخص واحد', two: 'شخصان', few: 'أشخاص', many: 'شخصًا' })

/** One tap to congratulate or console, with or without an account. */
export default function Reaction({ eventId, type }: { eventId: string; type: string }) {
  const [on, setOn] = useState(() => reacted(eventId))
  const [count, setCount] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { let current = true; countFor(eventId, (value) => { if (current) setCount(value) }); return () => { current = false } }, [eventId])

  async function toggle() {
    if (busy) return
    const next = !on
    setBusy(true)
    setOn(next)
    setCount((value) => Math.max(0, (value ?? 0) + (next ? 1 : -1)))
    try { setCount(await react(eventId, next)) } catch (error) {
      console.error('reaction not saved', error)
      setOn(!next)
      setCount((value) => Math.max(0, (value ?? 0) + (next ? -1 : 1)))
    }
    setBusy(false)
  }

  return <div className={`story-reaction${type === 'death' ? ' is-grief' : ''}`}>
    <button type="button" aria-pressed={on} onClick={() => void toggle()}><svg viewBox="0 0 24 24" aria-hidden="true">{type === 'death'
      ? <path d="M8 21v-8.500L6 6.500a1.500 1.500 0 0 1 2.800-1L12 12l3.200-6.500a1.500 1.500 0 0 1 2.800 1l-2 6V21" /> : <path d="M12 20.500 4.300 12.800a5 5 0 0 1 7.100-7.100l.6.6.6-.6a5 5 0 0 1 7.100 7.100z" />}</svg>{words[type] ?? 'ما شاء الله'}</button>
    {count !== null && count > 0 && <span>{on ? (count > 1 ? `أنت و${others(count - 1)}` : 'أنت') : others(count)}</span>}
  </div>
}
