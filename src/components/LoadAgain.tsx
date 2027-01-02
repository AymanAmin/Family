import { useEffect, useRef } from 'react'

/** Shown when the database did not answer. Tries once more by itself, then leaves it to the reader. */
let lastTry = 0
export default function LoadAgain({ onAgain }: { onAgain: () => void }) {
  const again = useRef(onAgain)
  again.current = onAgain
  useEffect(() => {
    if (Date.now() - lastTry < 30_000) return
    const timer = window.setTimeout(() => { lastTry = Date.now(); again.current() }, 4_000)
    return () => window.clearTimeout(timer)
  }, [])
  return <div className="load-again" role="alert"><p>الخدمة مشغولة الآن، ولم تصل البيانات.</p><button type="button" onClick={onAgain}>حاول مرة أخرى</button></div>
}
