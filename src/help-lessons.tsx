import type { ReactNode } from 'react'
import { HeritageIcon, Portrait } from './components/Heritage'
import type { HelpTopic } from './lib/help'
import type { HeritageIconName } from './lib/heritage'

/**
 * Small working models of the real add screens. Keep the labels identical to the forms in App.tsx:
 * people look for the same words after watching. The names are invented.
 */
export type SceneState = {
  typed: string
  /** The list is open and the finger goes to the wanted row. */
  picking: boolean
  done: boolean
}
export type LessonStep = { text: string; hint?: string; type?: string; pick?: boolean; scene: (state: SceneState) => ReactNode }
export type Lesson = { tab: string; mode: HelpTopic; action: string; steps: LessonStep[] }

const son = 'راشد حمد سالم'
const father = 'حمد سالم الراشد'
const bride = 'ريم خالد المنصور'

function Form({ title, children }: { title?: string; children: ReactNode }) {
  return <><div className="hl-bar">إضافة جديدة</div><div className="hl-body">{title && <b className="hl-title">{title}</b>}{children}</div></>
}

function Field({ label, value, placeholder, target, caret, select }: { label: string; value?: string; placeholder?: string; target?: boolean; caret?: boolean; select?: boolean }) {
  return <div className="hl-field"><span>{label}</span>
    <div className={`hl-input${select ? ' is-select' : ''}${caret ? ' is-focus' : ''}`} data-tap={target || undefined}>
      {value || (!caret && placeholder ? <i>{placeholder}</i> : null)}{caret && <u />}
    </div>
  </div>
}

function PersonRow({ name, gender, target, chosen }: { name: string; gender: string; target?: boolean; chosen?: boolean }) {
  return <div className={`hl-person${chosen ? ' is-chosen' : ''}`} data-tap={target || undefined}><Portrait className="hl-face" gender={gender} name={name} /><b>{name}</b></div>
}

function Picker({ label, name, gender, state }: { label: string; name: string; gender: string; state: SceneState }) {
  if (state.done) return <div className="hl-field"><span>{label}</span><PersonRow name={name} gender={gender} chosen /></div>
  return <>
    <Field label={label} value={state.typed} placeholder="اكتب بداية الاسم — حرفين على الأقل" target={!state.picking} caret={Boolean(state.typed)} />
    {(state.picking || state.typed.length > 1) && <div className="hl-list">
      <PersonRow name={name} gender={gender} target={state.picking} />
      <PersonRow name={gender === 'female' ? 'ريم أحمد عثمان' : name.startsWith('حمد') ? 'حمد إدريس صالح' : 'راشد عمر فضل'} gender={gender} />
    </div>}
  </>
}

function Options({ label, options, wanted, state }: { label: string; options: string[]; wanted: string; state: SceneState }) {
  return <>
    <Field label={label} value={state.done ? wanted : options[0]} select target={!state.picking} />
    {state.picking && <div className="hl-list">{options.map((option) => <div key={option} className="hl-option" data-tap={option === wanted || undefined}>{option}</div>)}</div>}
  </>
}

function Sent({ children, title }: { children: ReactNode; title: string }) {
  return <><div className="hl-bar">إضافة جديدة</div><div className="hl-sent"><span className="hl-tick"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="m8 17 5.500 5.500L24.500 10.500" /></svg></span><b>{title}</b>{children}</div></>
}

const openAdd: LessonStep = {
  text: 'اضغط «إضافة» في أسفل الشاشة',
  hint: 'الإضافة تحتاج إلى حساب في التطبيق.',
  scene: () => <div className="hl-home">
    <div className="hl-bar">صلة القرابة</div>
    <div className="hl-village"><HeritageIcon name="families" /><HeritageIcon name="home" /><HeritageIcon name="tree" /></div>
    <div className="hl-nav">{([['home', 'الرئيسية'], ['people', 'الأفراد'], ['add', 'إضافة'], ['tree', 'الشجرة'], ['sections', 'الأقسام']] as [HeritageIconName, string][]).map(([icon, label]) =>
      <span key={icon} className={icon === 'add' ? 'is-add' : ''} data-tap={icon === 'add' || undefined}><HeritageIcon name={icon} />{label}</span>)}</div>
  </div>,
}

const choose = (wanted: string): LessonStep => ({
  text: `اختر «${wanted}»`,
  scene: (state) => <div className="hl-home">
    <div className="hl-bar">صلة القرابة</div>
    <div className="hl-sheet"><b>ماذا تريد أن تضيف؟</b>{([['person', 'شخص جديد'], ['families', 'عائلة جديدة'], ['news', 'مناسبة جديدة'], ['kinship', 'صلة قرابة']] as [HeritageIconName, string][]).map(([icon, label]) =>
      <div key={icon} className={state.done && label === wanted ? 'is-on' : ''} data-tap={label === wanted || undefined}><span className={`hl-icon is-${icon}`}><HeritageIcon name={icon} /></span>{label}</div>)}</div>
  </div>,
})

const relations = ['والد أو والدة', 'ابن أو ابنة', 'زوج أو زوجة', 'أخ أو أخت']

export const lessons: Record<HelpTopic, Lesson> = {
  person: {
    tab: 'شخص', mode: 'person', action: 'أضف شخصًا الآن',
    steps: [
      openAdd,
      choose('شخص جديد'),
      {
        text: 'اكتب الاسم كاملًا', hint: 'إن كان الاسم مضافًا من قبل فسيظهر لك تحته، فلا تكرره.', type: son,
        scene: (state) => <Form title="إضافة شخص">
          <Field label="الاسم الكامل *" value={state.typed} target caret={!state.done && Boolean(state.typed)} />
          <div className={`hl-note${state.done ? ' is-good' : ''}`}>{state.done ? 'لا يظهر سجل يبدأ بهذا الاسم حاليًا.' : 'سنخبرك إن كان الاسم مضافًا من قبل.'}</div>
        </Form>,
      },
      {
        text: 'اختر صلته بشخص موجود في السجل', hint: 'هذه الخطوة اختيارية، لكنها تضعه في مكانه من الشجرة.', pick: true,
        scene: (state) => <Form title="صلة القرابة مع شخص موجود"><Options label="نوع العلاقة" options={['بدون صلة الآن', ...relations.slice(0, 3)]} wanted="ابن أو ابنة" state={state} /></Form>,
      },
      {
        text: 'اكتب أول اسم الأب ثم اختره', hint: 'مع «ابن أو ابنة» اختر الأب، لا الأم.', type: 'حمد', pick: true,
        scene: (state) => <Form title="صلة القرابة مع شخص موجود"><Picker label="الأب الذي يُنسب إليه *" name={father} gender="male" state={state} /></Form>,
      },
      {
        text: 'أكمل ما تعرفه فقط', hint: 'ما لا تعرفه اتركه فارغًا.', type: '1988',
        scene: (state) => <Form><Field label="الجنس" value="ذكر" select /><Field label="سنة الميلاد" value={state.typed} target caret={!state.done && Boolean(state.typed)} /><Field label="وصف أو نبذة" /></Form>,
      },
      {
        text: 'اضغط زر الإرسال', hint: 'تراجعه الإدارة، ثم يظهر في السجل.',
        scene: (state) => state.done
          ? <Sent title="وصل طلبك للمراجعة"><div className="hl-pair"><PersonRow name={father} gender="male" /><i /><PersonRow name={son} gender="male" /></div></Sent>
          : <Form title="إضافة شخص"><Field label="الاسم الكامل *" value={son} /><Field label="نوع العلاقة" value="ابن أو ابنة" select /><div className="hl-button" data-tap>إرسال الشخص والصلة للمراجعة</div></Form>,
      },
    ],
  },
  relationship: {
    tab: 'صلة قرابة', mode: 'relationship', action: 'أضف صلة قرابة الآن',
    steps: [
      openAdd,
      choose('صلة قرابة'),
      {
        text: 'اختر الشخص الأول', hint: 'يجب أن يكون الشخصان موجودين في السجل من قبل.', type: 'حمد', pick: true,
        scene: (state) => <Form title="إضافة صلة قرابة"><Picker label="الشخص الأول *" name={father} gender="male" state={state} /></Form>,
      },
      {
        text: 'حدّد صلته بالشخص الثاني', hint: 'أي: ماذا يكون الأول للثاني؟', pick: true,
        scene: (state) => <Form title="إضافة صلة قرابة"><Options label="صلته بالشخص الثاني *" options={[...relations].reverse()} wanted="والد أو والدة" state={state} /></Form>,
      },
      {
        text: 'اختر الشخص الثاني', hint: 'ثم اقرأها جملة واحدة لتتأكد: «حمد والد راشد».', type: 'راشد', pick: true,
        scene: (state) => <Form title="إضافة صلة قرابة">
          <Picker label="الشخص الثاني *" name={son} gender="male" state={state} />
          {state.done && <div className="hl-sentence"><b>حمد</b><span>والد</span><b>راشد</b></div>}
        </Form>,
      },
      {
        text: 'اضغط زر الإرسال', hint: 'بعد الاعتماد تظهر الصلة في صفحتي الشخصين وفي الشجرة.',
        scene: (state) => state.done
          ? <Sent title="وصل طلبك للمراجعة"><div className="hl-pair"><PersonRow name={father} gender="male" /><i /><PersonRow name={son} gender="male" /></div></Sent>
          : <Form title="إضافة صلة قرابة"><Field label="الشخص الثاني *" value={son} /><div className="hl-sentence"><b>حمد</b><span>والد</span><b>راشد</b></div><div className="hl-button" data-tap>إرسال صلة القرابة للمراجعة</div></Form>,
      },
    ],
  },
  event: {
    tab: 'خبر', mode: 'event', action: 'أضف خبرًا الآن',
    steps: [
      openAdd,
      choose('مناسبة جديدة'),
      {
        text: 'اختر نوع المناسبة', hint: 'زواج، مولود، سماية، تخرج، وفاة، أو خبر عائلي.', pick: true,
        scene: (state) => <Form title="إضافة مناسبة"><Options label="نوع المناسبة *" options={['خبر عائلي', 'زواج', 'مولود', 'وفاة وعزاء']} wanted="زواج" state={state} /></Form>,
      },
      {
        text: 'اكتب عنوانًا قصيرًا', hint: 'هذا ما يقرؤه الناس أولًا في أخبار البلد.', type: 'زواج راشد وريم',
        scene: (state) => <Form title="إضافة مناسبة"><Field label="نوع المناسبة *" value="زواج" select /><Field label="عنوان المناسبة *" value={state.typed} target caret={!state.done && Boolean(state.typed)} /></Form>,
      },
      {
        text: 'اختر أصحاب المناسبة من السجل', hint: 'من ليس في السجل أضفه أولًا من «شخص جديد».', type: 'ريم', pick: true,
        scene: (state) => <Form><div className="hl-field"><span>الطرف الأول *</span><PersonRow name={son} gender="male" chosen /></div><Picker label="الطرف الثاني *" name={bride} gender="female" state={state} /></Form>,
      },
      {
        text: 'أضف التاريخ والمكان والتفاصيل', hint: 'كلها اختيارية، وتفيد من يريد الحضور.', type: 'النادي',
        scene: (state) => <Form><Field label="التاريخ" value="15 / 1 / 2027" /><Field label="المكان" value={state.typed} target caret={!state.done && Boolean(state.typed)} /><Field label="التفاصيل" value={state.done ? 'الدعوة عامة للجميع' : ''} /></Form>,
      },
      {
        text: 'اضغط زر الإرسال', hint: 'بعد الاعتماد يُنشر الخبر في أخبار البلد.',
        scene: (state) => state.done
          ? <Sent title="وصل خبرك للمراجعة"><div className="hl-paper"><small>أخبار البلد</small><HeritageIcon name="wedding" /><b>زواج راشد وريم</b><span>15 / 1 / 2027 · النادي</span></div></Sent>
          : <Form title="إضافة مناسبة"><Field label="عنوان المناسبة *" value="زواج راشد وريم" /><Field label="المكان" value="النادي" /><div className="hl-button" data-tap>إرسال للمراجعة</div></Form>,
      },
    ],
  },
}
