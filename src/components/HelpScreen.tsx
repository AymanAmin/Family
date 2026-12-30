import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { lessons, relativeChoices, relativeLesson, type Lesson, type SceneState } from '../help-lessons'
import { ADD_EVENT, closeHelp, dropHelp, type HelpForm, type HelpRelative, type HelpTopic } from '../lib/help'
import { findAnswer, helpAnswers, type HelpAnswer } from '../lib/helpAnswers'
import { HeritageIcon } from './Heritage'

type Phase = 'rest' | 'tap' | 'type' | 'pick' | 'picked' | 'done'
const TOPICS: { id: HelpTopic; label: string }[] = [{ id: 'person', label: 'شخص' }, { id: 'profile', label: 'من الملف' }, { id: 'relationship', label: 'صلة قرابة' }, { id: 'event', label: 'خبر' }]
const overProfile = () => window.location.hash.startsWith('#/person/')
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function openForm(topic: HelpForm) {
  dropHelp()
  window.dispatchEvent(new CustomEvent(ADD_EVENT, { detail: topic }))
}

function pressNav(label: string) {
  const find = () => [...document.querySelectorAll<HTMLButtonElement>('.mobile-bottom-nav button, .desktop-nav button, .home-navigation-hub-item, .topbar button')].find((button) => button.textContent?.includes(label))
  find()?.click()
}

/** The lesson's real counterpart: a form, the person's page underneath, or the directory to pick someone. */
function tryLesson(lesson: Lesson) {
  if (lesson.form) openForm(lesson.form)
  else if (overProfile()) closeHelp()
  else { dropHelp(); pressNav('الأفراد') }
}

function LessonPlayer({ lesson }: { lesson: Lesson }) {
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<Phase>(() => calm() ? 'done' : 'rest')
  const [letters, setLetters] = useState(0)
  const [playing, setPlaying] = useState(() => !calm())
  const stage = useRef<HTMLDivElement>(null)
  const finger = useRef<HTMLSpanElement>(null)
  const step = lesson.steps[index]
  const word = step.type ?? ''
  const last = index === lesson.steps.length - 1
  const finished = last && phase === 'done' && !playing

  // One timer at a time walks: rest → tap → type → pick → picked → done → next step.
  useEffect(() => {
    if (!playing) return
    const [wait, next] = ((): [number, () => void] => {
      if (phase === 'rest') return [1500, () => setPhase('tap')]
      if (phase === 'tap') return [420, () => setPhase(word ? 'type' : step.pick ? 'pick' : 'done')]
      if (phase === 'type') return letters < word.length ? [95, () => setLetters(letters + 1)] : [450, () => setPhase(step.pick ? 'pick' : 'done')]
      if (phase === 'pick') return [1100, () => setPhase('picked')]
      if (phase === 'picked') return [420, () => setPhase('done')]
      return last ? [900, () => setPlaying(false)] : [2300, () => go(index + 1)]
    })()
    const timer = window.setTimeout(() => { if (!document.hidden) next(); else setPlaying(false) }, wait)
    return () => window.clearTimeout(timer)
  })

  // The finger follows whatever the scene marks as the thing to touch.
  useLayoutEffect(() => {
    const box = stage.current
    const hand = finger.current
    if (!box || !hand) return
    const target = box.querySelector<HTMLElement>('[data-tap]')
    if (!target || phase === 'done') { hand.style.opacity = '0'; return }
    // Offsets, not rectangles: the list may still be sliding in when this runs.
    let x = target.offsetWidth / 2
    let y = target.offsetHeight * .6
    for (let node: HTMLElement | null = target; node && node !== box; node = node.offsetParent as HTMLElement | null) { x += node.offsetLeft; y += node.offsetTop }
    hand.style.opacity = '1'
    hand.style.translate = `${x}px ${y}px`
  }, [index, phase])

  function go(next: number) {
    setIndex(next)
    setLetters(0)
    setPhase(calm() && !playing ? 'done' : 'rest')
  }

  function restart() { setIndex(0); setLetters(0); setPhase('rest'); setPlaying(true) }

  const state: SceneState = {
    typed: phase === 'done' || phase === 'pick' || phase === 'picked' ? word : word.slice(0, letters),
    picking: phase === 'pick' || phase === 'picked',
    done: phase === 'done',
  }

  return <div className="help-lesson">
    <div className="help-progress" aria-hidden="true">{lesson.steps.map((_, i) => <i key={i} className={i < index || (i === index && phase === 'done') ? 'is-past' : i === index ? 'is-now' : ''} />)}</div>
    <div className="help-words">
      <small>الخطوة {index + 1} من {lesson.steps.length}</small>
      <strong>{step.text}</strong>
      <p>{step.hint ?? ' '}</p>
    </div>
    <div ref={stage} className={`help-stage is-${phase}`} aria-hidden="true">
      <div className="hl-phone" key={index}>{step.scene(state)}</div>
      <span ref={finger} className="help-finger"><svg viewBox="0 0 40 48"><path d="M14 25V8.500a4 4 0 0 1 8 0V21l9.500 2.200c2.700.6 4.300 2.900 4 5.600l-1 9.200c-.4 4-3.300 7-7.300 7H19c-2.600 0-4.800-1.200-6.300-3.300L5.200 31c-1.300-1.900-.8-4.200.9-5.200 1.600-1 3.500-.6 4.700.8z" /></svg></span>
    </div>
    <div className="help-controls">
      <button type="button" disabled={index === 0} onClick={() => go(index - 1)}>السابق</button>
      {finished
        ? <button type="button" className="help-play" onClick={restart}>إعادة</button>
        : <button type="button" className="help-play" onClick={() => { if (phase === 'done' && last) restart(); else { if (!playing && phase === 'done') setPhase('rest'); setPlaying(!playing) } }}>{playing ? 'إيقاف' : 'تشغيل'}</button>}
      <button type="button" disabled={last} onClick={() => go(index + 1)}>التالي</button>
    </div>
    <button type="button" className="primary help-try" onClick={() => tryLesson(lesson)}>{!lesson.form && overProfile() ? 'ارجع إلى الملف وأضف الآن' : lesson.action}</button>
    <details className="help-written"><summary>اقرأ الخطوات مكتوبة</summary><ol>{lesson.steps.map((item) => <li key={item.text}><b>{item.text}</b>{item.hint && <span>{item.hint}</span>}</li>)}</ol></details>
  </div>
}

type Message = { id: number; mine?: boolean; text: string; answer?: HelpAnswer; suggest?: boolean }
const STARTERS = 6

function HelpChat({ onWatch }: { onWatch: (topic: HelpTopic) => void }) {
  const [messages, setMessages] = useState<Message[]>([])
  const [thinking, setThinking] = useState(false)
  const [text, setText] = useState('')
  const [all, setAll] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const timer = useRef(0)
  const asked = new Set(messages.map((message) => message.text))
  const open = helpAnswers.filter((item) => !asked.has(item.question))

  useEffect(() => () => window.clearTimeout(timer.current), [])
  useEffect(() => {
    if (messages.length) end.current?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' })
  }, [messages, thinking])

  function ask(question: string, known?: HelpAnswer) {
    window.clearTimeout(timer.current)
    const id = Date.now()
    setMessages((list) => [...list, { id, mine: true, text: question }])
    setThinking(true)
    timer.current = window.setTimeout(() => {
      const answer = known ?? findAnswer(question)
      setThinking(false)
      setMessages((list) => [...list, answer
        ? { id: id + 1, text: answer.answer, answer }
        : { id: id + 1, text: 'لم أجد جوابًا لهذا السؤال. جرّب كلمات أخرى، أو اختر من الأسئلة أدناه.' }])
    }, calm() ? 0 : 600)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const question = text.trim()
    if (!question || thinking) return
    setText('')
    ask(question)
  }

  return <section className="help-chat" aria-label="اسأل عن الإضافة">
    <h2>عندك سؤال؟</h2>
    <p>اختر سؤالك أو اكتبه، ويأتيك الجواب الجاهز فورًا.</p>
    {(messages.length > 0 || thinking) && <div className="help-messages" aria-live="polite">
      {messages.map((message) => <div key={message.id} className={message.mine ? 'help-bubble is-mine' : 'help-bubble'}>
        <span>{message.text}</span>
        {message.answer && (message.answer.watch || message.answer.add || message.answer.go) && <div className="help-bubble-actions">
          {message.answer.watch && <button type="button" onClick={() => onWatch(message.answer!.watch!)}>شاهد الطريقة</button>}
          {message.answer.add && <button type="button" onClick={() => openForm(message.answer!.add!)}>{lessons[message.answer.add].action}</button>}
          {message.answer.go && <button type="button" onClick={() => { dropHelp(); pressNav(message.answer!.go!.nav) }}>{message.answer.go.label}</button>}
        </div>}
      </div>)}
      {thinking && <div className="help-bubble is-thinking" aria-label="لحظة"><i /><i /><i /></div>}
      <div ref={end} />
    </div>}
    <div className="help-questions">{(all ? open : open.slice(0, STARTERS)).map((item) => <button key={item.id} type="button" disabled={thinking} onClick={() => ask(item.question, item)}>{item.question}</button>)}
      {!all && open.length > STARTERS && <button type="button" className="is-more" onClick={() => setAll(true)}>أسئلة أخرى</button>}</div>
    <form onSubmit={submit}><input value={text} onChange={(event) => setText(event.target.value)} placeholder="اكتب سؤالك هنا" aria-label="اكتب سؤالك" maxLength={160} enterKeyHint="send" /><button className="primary" type="submit" disabled={!text.trim() || thinking}>اسأل</button></form>
  </section>
}

export default function HelpScreen({ topic }: { topic: HelpTopic }) {
  const [shown, setShown] = useState<HelpTopic>(topic)
  const [round, setRound] = useState(0)
  const [relative, setRelative] = useState<HelpRelative>('son')
  useEffect(() => setShown(topic), [topic])

  function watch(next: HelpTopic) {
    setShown(next)
    setRound((value) => value + 1)
    window.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' })
  }

  return <section className="help-screen" aria-label="كيف أضيف؟">
    <header className="help-head"><HeritageIcon name="help" /><h1>كيف أضيف؟</h1><button type="button" onClick={closeHelp}>رجوع</button></header>
    <div className="segmented-control help-tabs" role="tablist" aria-label="ماذا تريد أن تضيف؟">{TOPICS.map(({ id, label }) => <button key={id} type="button" role="tab" aria-selected={id === shown} className={id === shown ? 'active' : ''} onClick={() => { setShown(id); setRound((value) => value + 1) }}>{label}</button>)}</div>
    {shown === 'profile' && <div className="help-relatives" role="group" aria-label="من تريد أن تضيف؟">{relativeChoices.map(({ id, label }) => <button key={id} type="button" aria-pressed={id === relative} onClick={() => { setRelative(id); setRound((value) => value + 1) }}>{label}</button>)}</div>}
    <LessonPlayer key={`${shown}-${round}`} lesson={shown === 'profile' ? relativeLesson(relative) : lessons[shown]} />
    <HelpChat onWatch={watch} />
  </section>
}
