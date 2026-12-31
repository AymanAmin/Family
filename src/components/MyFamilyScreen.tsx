import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { arabicCount, shortName } from '../lib/arabicText'
import { announceLink, fatherNameFrom, findPeople, isSettled, keepAnswer, loadMe, loadQuestions, rememberGuest, sendAfterLogin, sendAnswer, sendFact, sendWaiting, settle, takeSentCount, waitingAnswers, type Fact, type Me, type Question, type Slot, type Someone } from '../lib/familyQuestions'
import { ADD_EVENT } from '../lib/help'
import { inviteFamily } from '../lib/invite'
import { closeOverlay, dropOverlay } from '../lib/overlayPage'
import { supabase } from '../lib/supabase'
import { HeritageIcon, Portrait } from './Heritage'
import PeoplePicker, { type PersonOption } from './PeoplePicker'

export const FAMILY_PARAM = 'family'
const questionsLeft = (count: number) => arabicCount(count, { one: 'سؤال واحد', two: 'سؤالان', few: 'أسئلة', many: 'سؤالًا' })
const wordsIn = (text: string) => text.trim().split(/\s+/).filter(Boolean).length

function pressNav(label: string) {
  [...document.querySelectorAll<HTMLButtonElement>('.mobile-bottom-nav button, .desktop-nav button')].find((button) => button.textContent?.includes(label))?.click()
}

/** First step for an account that is not tied to a person yet. */
function WhoAreYou({ userId, onChosen }: { userId: string | null; onChosen: () => void }) {
  const [person, setPerson] = useState<PersonOption | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [absent, setAbsent] = useState(false)

  async function confirm() {
    if (!person) return
    rememberGuest({ id: person.id, name: person.full_name, gender: person.gender === 'male' || person.gender === 'female' ? person.gender : null })
    if (!userId) { onChosen(); return }
    setBusy(true)
    setError('')
    const { error: failure } = await supabase!.from('account_link_requests').insert({ user_id: userId, person_id: person.id, status: 'pending' })
    setBusy(false)
    if (failure) { console.error('link request failed', failure); setError('تعذر إرسال الطلب. تأكد من الاتصال وحاول مرة أخرى.'); return }
    announceLink()
    onChosen()
  }

  return <div className="family-card">
    <h2>من أنت في السجل؟</h2>
    <p>اكتب اسمك واختره، فنعرف أهلك ونسألك عن الناقص منهم.{!userId && ' لا تحتاج إلى حساب لتبدأ.'}</p>
    <PeoplePicker label="اسمك" value={person?.id ?? ''} onChange={(_, chosen) => { setPerson(chosen ?? null); setError('') }} />
    {error && <div className="context-sheet-error" role="alert">{error}</div>}
    {person ? <button className="primary" type="button" disabled={busy} onClick={() => void confirm()}>{busy ? 'جارٍ الإرسال…' : 'نعم، هذا أنا'}</button>
      : absent ? <div className="family-absent"><p>جرّب كتابة أخرى لاسمك الأول. إن لم تجده فأضف نفسك كشخص جديد، واربط حسابك بعد اعتماد الإضافة.</p><button type="button" onClick={() => { dropOverlay(FAMILY_PARAM); window.dispatchEvent(new CustomEvent(ADD_EVENT, { detail: 'person' })) }}>أضف نفسي</button></div>
        : <button className="is-quiet" type="button" onClick={() => setAbsent(true)}>لا أجد اسمي</button>}
  </div>
}

type Choice = { id: string; name: string } | { name: string }

/** Finds the person in the register while typing, and offers a new record only next to those results. */
function NameAnswer({ label, start, gender, excludeId, likely = [], complete, submitLabel, onSend }: {
  label: string; start: string; gender: 'male' | 'female'; excludeId: string
  /** Offered before anything is typed. */
  likely?: Someone[]
  /** Turns a first name into the full one, when the father is known. */
  complete?: (text: string) => string
  submitLabel: string; onSend: (choice: Choice) => Promise<void>
}) {
  const [text, setText] = useState(start)
  const [found, setFound] = useState<Awaited<ReturnType<typeof findPeople>>>([])
  const [searched, setSearched] = useState('')
  const [choice, setChoice] = useState<Choice | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const full = complete ? complete(text) : text.trim()

  useEffect(() => {
    if (full.length < 2) { setFound([]); setSearched(''); return }
    let current = true
    const timer = window.setTimeout(() => {
      findPeople(full, gender, excludeId).then((rows) => { if (current) { setFound(rows); setSearched(full) } }).catch(() => { if (current) { setFound([]); setSearched(full) } })
    }, 320)
    return () => { current = false; window.clearTimeout(timer) }
  }, [full, gender, excludeId])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!choice || busy) return
    setBusy(true)
    setError('')
    try { await onSend(choice) } catch (failure) { console.error('answer not saved', failure); setError('تعذر حفظ الجواب. تأكد من الاتصال وحاول مرة أخرى.'); setBusy(false) }
  }

  const ready = searched === full && full.length > 1
  const isNew = choice !== null && !('id' in choice)
  return <form className="family-answer" onSubmit={submit}>
    <label><span>{label}</span><input value={text} onChange={(event) => { setText(event.target.value); setChoice(null); setError('') }} autoComplete="off" enterKeyHint="search" /></label>
    {full.length < 2 && likely.length > 0 && <div className="family-options" role="group" aria-label="اقتراحات">{likely.map((row) => <button key={row.id} type="button" aria-pressed={choice !== null && 'id' in choice && choice.id === row.id} onClick={() => setChoice({ id: row.id, name: row.name })}><Portrait className="family-face" gender={row.gender} name={row.name} /><span><b>{row.name}</b><small>مسجل من قبل</small></span></button>)}</div>}
    {ready && <div className="family-options" role="group" aria-label="اختر الشخص">
      {found.map((row) => <button key={row.id} type="button" aria-pressed={choice !== null && 'id' in choice && choice.id === row.id} onClick={() => setChoice({ id: row.id, name: row.name })}>
        <Portrait className="family-face" gender={row.gender} name={row.name} /><span><b>{row.name}</b><small>{row.birthYear ? `مسجل، مواليد ${row.birthYear}` : 'مسجل من قبل'}</small></span></button>)}
      {wordsIn(full) >= 2 ? <button type="button" className="is-add" aria-pressed={isNew} onClick={() => setChoice({ name: full })}><i aria-hidden="true">＋</i><span><b>{full}</b><small>{found.length ? 'ليس أحد هؤلاء، أضفه جديدًا' : 'غير مسجل، أضفه جديدًا'}</small></span></button>
        : <p>اكتب الاسم مع اسم الأب على الأقل لتضيفه.</p>}
    </div>}
    {error && <div className="context-sheet-error" role="alert">{error}</div>}
    <button className="primary" type="submit" disabled={!choice || busy}>{busy ? 'جارٍ الحفظ…' : submitLabel}</button>
  </form>
}

function ParentQuestion({ question, recent, submitLabel, onSend, onSkip }: { question: Extract<Question, { kind: 'parent' }>; recent: Someone[]; submitLabel: string; onSend: (slot: Slot, choice: Choice) => Promise<void>; onSkip: () => void }) {
  const { about, slot, relation } = question
  const father = slot === 'father'
  const gender = father ? 'male' : 'female'
  // The mother just named for one child is probably the mother of the next.
  const likely = question.likely.length ? question.likely : relation === 'أخيك' || relation === 'أختك' ? recent.filter((person) => person.gender === gender) : []
  return <>
    <Portrait className="family-portrait" gender={about.gender} name={about.name} />
    <h2>{relation ? `من ${father ? 'والد' : 'والدة'} ${relation}؟` : father ? 'من والدك؟' : 'من والدتك؟'}</h2>
    {relation && <p>{about.name}</p>}
    <NameAnswer label={father ? 'اسم الوالد' : 'اسم الوالدة'} start={father ? fatherNameFrom(about.name) : ''} gender={gender} excludeId={about.id} likely={likely} submitLabel={submitLabel} onSend={(choice) => onSend(slot, choice)} />
    <button className="is-quiet" type="button" onClick={onSkip}>لا أعرف</button>
  </>
}

function MoreQuestion({ question, submitLabel, onSend, onDone }: { question: Extract<Question, { kind: 'more' }>; submitLabel: string; onSend: (slot: Slot, choice: Choice) => Promise<void>; onDone: () => void }) {
  const [slot, setSlot] = useState<Slot | null>(null)
  const [added, setAdded] = useState<string[]>([])
  const children = question.group === 'children'
  const names = [...question.have.map((person) => shortName(person.name)), ...added]
  const father = question.fatherName
  const options: [Slot, string][] = children ? [['son', 'ابن'], ['daughter', 'ابنة']] : [['brother', 'أخ'], ['sister', 'أخت']]
  // A first name alone is enough when the father is known.
  const complete = (text: string) => {
    const typed = text.trim()
    const isFirstName = wordsIn(typed) === 1 || (wordsIn(typed) === 2 && wordsIn(shortName(`${typed} س`)) === 3)
    return father && isFirstName ? `${typed} ${father}` : typed
  }

  return <>
    <h2>{names.length ? (children ? 'هل ينقص أحد من أبنائك؟' : 'هل ينقص أحد من إخوتك؟') : children ? 'هل لديك أبناء؟' : 'هل لديك إخوة أو أخوات؟'}</h2>
    {names.length > 0 && <ul className="family-names">{names.map((name, i) => <li key={`${name}-${i}`}>{name}</li>)}</ul>}
    {slot ? <><NameAnswer key={`${slot}-${added.length}`} label={father ? 'الاسم الأول يكفي' : 'الاسم الكامل'} start="" gender={slot === 'son' || slot === 'brother' ? 'male' : 'female'} excludeId={question.about.id} complete={complete} submitLabel={submitLabel}
      onSend={async (choice) => { await onSend(slot, choice); setAdded((list) => [...list, shortName(choice.name)]); setSlot(null) }} />
      <button className="is-quiet" type="button" onClick={() => setSlot(null)}>إلغاء</button></>
      : <><div className="family-pair">{options.map(([id, label]) => <button key={id} type="button" onClick={() => setSlot(id)}>＋ {label}</button>)}</div>
        <button className="primary" type="button" onClick={onDone}>{names.length ? 'لا ينقص أحد' : 'لا'}</button></>}
  </>
}

function FactQuestion({ question, onSend, onSkip }: { question: Extract<Question, { kind: 'fact' }>; onSend: (fact: Fact) => Promise<void>; onSkip: (days: number) => void }) {
  const { about, relation, fact } = question
  const female = about.gender === 'female'
  const [year, setYear] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const typed = Number(year.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))))
  const valid = typed >= 1800 && typed <= new Date().getFullYear()

  async function send(value: Fact) {
    setBusy(true)
    setError('')
    try { await onSend(value) } catch (failure) { console.error('fact not saved', failure); setError('تعذر حفظ الجواب. تأكد من الاتصال وحاول مرة أخرى.'); setBusy(false) }
  }

  // The nominative here: "هل جدك على قيد الحياة؟" / "في أي سنة ولد جدك؟"
  const who = relation === 'أخيك' ? 'أخوك' : relation
  return <>
    <Portrait className="family-portrait" gender={about.gender} name={about.name} />
    <h2>{fact === 'alive' ? `هل ${who} على قيد الحياة؟` : relation ? `في أي سنة ${female ? 'وُلدت' : 'وُلد'} ${who}؟` : 'في أي سنة وُلدت؟'}</h2>
    {relation && <p>{about.name}</p>}
    {fact === 'born' && <label className="family-year"><span>سنة الميلاد، ولو بالتقريب</span><input value={year} onChange={(event) => setYear(event.target.value.replace(/[^0-9٠-٩]/g, '').slice(0, 4))} inputMode="numeric" autoComplete="off" /></label>}
    {error && <div className="context-sheet-error" role="alert">{error}</div>}
    {fact === 'alive' ? <div className="family-pair"><button type="button" disabled={busy} onClick={() => onSkip(365)}>نعم، {female ? 'حفظها' : 'حفظه'} الله</button><button type="button" disabled={busy} onClick={() => void send({ deceased: true })}>{female ? 'توفيت، رحمها الله' : 'توفي، رحمه الله'}</button></div>
      : <button className="primary" type="button" disabled={!valid || busy} onClick={() => void send({ birthYear: typed })}>{busy ? 'جارٍ الحفظ…' : 'احفظ'}</button>}
    <button className="is-quiet" type="button" disabled={busy} onClick={() => onSkip(30)}>{fact === 'born' ? 'لا أعرف' : 'تخطَّ السؤال'}</button>
  </>
}

export default function MyFamilyScreen() {
  const [me, setMe] = useState<Me | null>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const [state, setState] = useState<'loading' | 'unknown' | 'ready' | 'failed'>('loading')
  const [queue, setQueue] = useState<Question[]>([])
  const [answered, setAnswered] = useState(0)
  const [notice, setNotice] = useState(() => takeSentCount() ? 'وصلت أجوبتك.' : '')
  // My own parents as named in this sitting.
  const [mine, setMine] = useState<Someone[]>([])
  const [waiting, setWaiting] = useState(() => waitingAnswers().length)
  const [sending, setSending] = useState(false)
  const card = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    setState('loading')
    try {
      const who = await loadMe()
      setUserId(who.userId)
      if (who.state !== 'known' || !who.me) { setState('unknown'); return }
      const questions = await loadQuestions(who.me.person)
      setMe(who.me)
      setQueue(questions.filter((question) => !isSettled(question.key)))
      setState('ready')
    } catch (error) { console.error('family questions failed', error); setState('failed') }
  }, [])
  useEffect(() => { void load() }, [load])

  const question = queue[0]
  function next(message: string) {
    setNotice(message)
    setQueue((list) => list.slice(1))
    window.scrollTo({ top: 0, behavior: 'auto' })
    card.current?.focus({ preventScroll: true })
  }
  async function send(anchor: Someone, slot: Slot, choice: Choice) {
    const answer = 'id' in choice ? { id: choice.id } : { name: choice.name }
    if (me?.guest) { keepAnswer({ anchorId: anchor.id, slot, answer }); setWaiting(waitingAnswers().length) }
    else await sendAnswer(anchor.id, slot, answer)
    setAnswered((count) => count + 1)
  }
  async function sendOneFact(anchor: Someone, fact: Fact) {
    if (me?.guest) { keepAnswer({ anchorId: anchor.id, fact }); setWaiting(waitingAnswers().length) }
    else await sendFact(anchor.id, fact)
    setAnswered((count) => count + 1)
  }
  function signIn() {
    sendAfterLogin()
    dropOverlay(FAMILY_PARAM)
    pressNav('الرئيسية')
    window.setTimeout(() => document.getElementById('auth-panel')?.scrollIntoView({ behavior: 'smooth' }), 400)
  }
  async function sendNow() {
    setSending(true)
    const result = await sendWaiting().catch((): null => null)
    setSending(false)
    setWaiting(waitingAnswers().length)
    setNotice(result?.sent ? 'وصلت أجوبتك.' : 'تعذر الإرسال. تأكد من الاتصال وحاول مرة أخرى.')
  }
  function notMe() { rememberGuest(null); void load() }

  return <section className="family-screen" aria-label="أكمل بيانات أهلك">
    <header className="help-head"><HeritageIcon name="families" /><h1>أكمل بيانات أهلك</h1><button type="button" onClick={() => closeOverlay(FAMILY_PARAM)}>رجوع</button></header>
    {state === 'loading' && <div className="family-card family-waiting" aria-label="جارٍ التحميل"><i /><i /><i /></div>}
    {state === 'failed' && <div className="family-card"><h2>تعذر التحميل</h2><p>تأكد من الاتصال ثم حاول مرة أخرى.</p><button className="primary" type="button" onClick={() => void load()}>حاول مرة أخرى</button></div>}
    {state === 'unknown' && <WhoAreYou userId={userId} onChosen={() => void load()} />}
    {state === 'ready' && me && <>
      <p className="family-status" role="status">{notice && <b>{notice} </b>}{question ? `بقي ${questionsLeft(queue.length)}.` : ''}</p>
      {question ? <div ref={card} tabIndex={-1} className="family-card" key={question.key}>
        {question.kind === 'parent'
          ? <ParentQuestion question={question} recent={mine} submitLabel={me.publishes ? 'أضف الآن' : me.guest ? 'احفظ الجواب' : 'أرسل الجواب'} onSend={async (slot, choice) => { await send(question.about, slot, choice); settle(question.key, 3650); if (question.about.id === me.person.id && 'id' in choice) setMine((list) => [...list, { id: choice.id, name: choice.name, gender: slot === 'father' ? 'male' : 'female' }]); next(me.isAdmin ? 'أُضيف.' : me.guest ? 'حفظنا جوابك.' : 'شكرًا، وصل جوابك.') }} onSkip={() => { settle(question.key, 30); next('') }} />
          : question.kind === 'fact' ? <FactQuestion question={question} onSend={async (fact) => { await sendOneFact(question.about, fact); settle(question.key, 3650); next(me.isAdmin ? 'أُضيف.' : me.guest ? 'حفظنا جوابك.' : 'شكرًا، وصل جوابك.') }} onSkip={(days) => { settle(question.key, days); next('') }} />
          : <MoreQuestion question={question} submitLabel={me.publishes ? 'أضف الآن' : me.guest ? 'احفظ الجواب' : 'أرسل الجواب'} onSend={(slot, choice) => send(question.about, slot, choice)} onDone={() => { settle(question.key, 180); next('') }} />}
      </div> : me.guest && waiting > 0 ? null : <div ref={card} tabIndex={-1} className="family-card family-done">
        <HeritageIcon name="thanks" /><h2>{answered ? 'شكرًا لك' : 'لا أسئلة الآن'}</h2>
        <p>{answered && !me.isAdmin ? `${me.publishes ? 'أُضيفت أجوبتك، وما يخص ملفات غيرك تراجعه الإدارة أولًا.' : 'تراجع الإدارة أجوبتك ثم تظهر في السجل.'} تابعها من «حسابي» ثم «طلباتي».` : 'أكملت كل ما نسأل عنه الآن.'} أرسل الصفحة لإخوتك وأهلك ليكملوا ما يعرفونه.</p>
        <button className="primary" type="button" onClick={inviteFamily}><HeritageIcon name="share" />أرسلها لأهلك</button>
      </div>}
      {waiting > 0 && (me.guest
        ? <div className="family-card family-waiting-answers"><h2>أجوبتك ({waiting}) لم تصل بعد</h2><p>محفوظة على هذا الهاتف. ادخل بحسابك لتصل إلى الإدارة، والدخول بـ Google ضغطة واحدة.</p><button className="primary" type="button" onClick={signIn}>ادخل وأرسلها</button></div>
        : <div className="family-card family-waiting-answers"><h2>أجوبتك ({waiting}) لم تصل بعد</h2><p>حفظتها على هذا الهاتف قبل الدخول.</p><button className="primary" type="button" disabled={sending} onClick={() => void sendNow()}>{sending ? 'جارٍ الإرسال…' : 'أرسلها الآن'}</button></div>)}
      {me.guest && <p className="family-status">أنت «{shortName(me.person.name)}» على هذا الهاتف. <button className="family-not-me" type="button" onClick={notMe}>لست أنا</button></p>}
      {!me.guest && !me.approved && <p className="family-status">طلب ربط حسابك باسم «{shortName(me.person.name)}» قيد المراجعة، ويمكنك الإجابة من الآن.</p>}
      {!me.publishes && !me.guest && question && <p className="family-status">كل جواب تراجعه الإدارة قبل أن يظهر.</p>}
    </>}
  </section>
}
