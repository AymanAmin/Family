import { normalizeArabicSearch } from './arabicSearch'
import type { HelpForm, HelpTopic } from './help'

export type HelpAnswer = {
  id: string
  question: string
  answer: string
  /** Other words people use for the same thing. */
  words: string
  watch?: HelpTopic
  add?: HelpForm
  go?: { label: string; nav: string }
}

/** Ready answers only: nothing typed here leaves the phone. Update them when a form or a rule changes. */
export const helpAnswers: HelpAnswer[] = [
  { id: 'when', question: 'أين ذهبت إضافتي؟', words: 'متى تظهر ظهرت تأخرت معلقة انتظار مراجعة اعتماد طلباتي نشر ما ظهر لم تظهر رفض مرفوضة', answer: 'وصلت إلى الإدارة لمراجعتها، ولا يراها الناس قبل الاعتماد. تابعها من «حسابي» ثم «طلباتي»: معلقة، أو معتمدة، أو مرفوضة ومعها ملاحظة المراجع إن وُجدت.', go: { label: 'افتح حسابي', nav: 'حسابي' } },
  { id: 'missing', question: 'لا أجد الشخص في القائمة', words: 'ما لقيت الاسم لم اجد غير موجود بحث يظهر اختيار قائمة', answer: 'اكتب أول اسمه كما هو في السجل، حرفين على الأقل، وجرّب كتابة أخرى للاسم. إن لم يظهر فهو غير مضاف أو لم يُعتمد بعد: أضفه من «شخص جديد»، ثم أكمل بعد اعتماده.', add: 'person' },
  { id: 'first', question: 'من أختار أولًا في صلة القرابة؟', words: 'الشخص الاول الثاني ترتيب علاقة والد ابن عكس', answer: 'اقرأها جملة واحدة: الشخص الأول، ثم صلته، ثم الشخص الثاني. مثال: «حمد» «والد» «راشد». إن كانت الجملة صحيحة فاختيارك صحيح.', watch: 'relationship' },
  { id: 'baby', question: 'كيف أضيف مولودًا جديدًا؟', words: 'مولود طفل ولادة ولد بنت سماية ابن ابنة', answer: 'افتح ملف أبيه، واضغط «＋ ابن» أو «＋ ابنة» في الأسرة المباشرة، واكتب اسمه. بعد اعتماده أضف خبر الولادة من «مناسبة جديدة» واختر نوعها «مولود» أو «سماية».', watch: 'profile' },
  { id: 'mother', question: 'كيف أضيف الأم أو الزوجة؟', words: 'ام والدة زوجة زوج حرم متزوج زواج امراة', answer: 'الزوجة: افتح ملف زوجها واضغط «＋ زوجة». والأم: افتح ملف ابنها أو بنتها واضغط «＋ أم». إن كانت مسجلة من قبل فاختر «موجود في الدليل».', watch: 'profile' },
  { id: 'dead', question: 'كيف أسجل شخصًا متوفى؟', words: 'وفاة متوفي مرحوم ميت توفى عزاء رحمه الله', answer: 'عند إضافته فعّل خيار «متوفى» أسفل سنة الميلاد. تاريخ الوفاة اختياري. ولنشر خبر عزاء اختر «مناسبة جديدة» ثم النوع «وفاة وعزاء».', add: 'person' },
  { id: 'unknown', question: 'لا أعرف تاريخ الميلاد', words: 'سنة العمر تاريخ ميلاد اعرف فارغ ناقص معلومات', answer: 'اتركه فارغًا. المطلوب هو الاسم فقط، والباقي يُكمل لاحقًا.' },
  { id: 'mistake', question: 'أخطأت في معلومة، كيف أصححها؟', words: 'خطا غلط تعديل تصحيح حذف امسح تغيير عدل', answer: 'افتح صفحة ما أضفته واضغط «تعديل»، ثم صحّح وأرسل. يظهر الزر لمن أضاف السجل وللمديرين؛ فإن لم يظهر لك فأبلغ أحد المديرين.' },
  { id: 'duplicate', question: 'ظهر لي اسم مشابه، ماذا أفعل؟', words: 'مكرر تكرار مشابه موجود نفس الاسم مضاف من قبل', answer: 'اضغط الاسم وانظر صفحته. إن كان الشخص نفسه فلا تضفه مرة أخرى. وإن كان شخصًا آخر يحمل الاسم نفسه فأكمل الإضافة.' },
  { id: 'account', question: 'كيف أنشئ حسابًا؟', words: 'تسجيل دخول حساب جوجل google بريد ايميل اشتراك سجل', answer: 'من أسفل الصفحة الرئيسية اختر «حساب جديد»، أو «المتابعة باستخدام Google» وهي الأسرع. التصفح لا يحتاج إلى حساب، والإضافة تحتاجه.', go: { label: 'افتح الرئيسية', nav: 'الرئيسية' } },
  { id: 'password', question: 'نسيت كلمة المرور', words: 'باسورد كلمة السر استعادة دخول رقم سري', answer: 'في صفحة الدخول اضغط «نسيت كلمة المرور؟» واكتب بريدك. ستصلك رسالة فيها رابط لتعيين كلمة جديدة.' },
  { id: 'me', question: 'كيف أربط حسابي باسمي؟', words: 'ربط هذا انا توثيق ملفي صفحتي اسمي موثق', answer: 'ابحث عن اسمك وافتح صفحتك، ثم اضغط «هذا أنا — ربط الحساب». يكتمل الربط بعد موافقة الإدارة.' },
  { id: 'photo', question: 'كيف أضيف صورة؟', words: 'صوره صور تصوير البوم وجه', answer: 'صور الأشخاص يضيفها المديرون. ويمكنك أنت استخدام صورة حسابك في Google على صفحتك بعد ربط حسابك باسمك.' },
  { id: 'who', question: 'من يرى ما أضيفه؟', words: 'خصوصية يشاهد الناس عام سر ظاهر الكل', answer: 'قبل الاعتماد تراه أنت والإدارة. وبعده يظهر لكل من يفتح التطبيق، فلا تكتب أرقام هواتف ولا معلومات خاصة.' },
  { id: 'profile', question: 'كيف أضيف من ملف الشخص؟', words: 'داخل ملف صفحة اب ابن ابنة زوج زوجة اخ اخت اسرة مباشرة قريب', answer: 'افتح ملف الشخص وانزل إلى «الأسرة المباشرة». تجد تحت كل قسم أزرار الإضافة: أب، أم، زوج أو زوجة، ابن، ابنة، أخ، أخت. اضغط الصلة واكتب الاسم وأرسل. تظهر الأزرار بعد تسجيل الدخول.', watch: 'profile' },
  { id: 'person', question: 'كيف أضيف شخصًا؟', words: 'اضافة شخص فرد جديد طريقة', answer: 'اضغط «إضافة» ثم «شخص جديد»، واكتب الاسم الكامل، واختر صلته بأبيه أو زوجه، ثم أرسل.', watch: 'person', add: 'person' },
  { id: 'relationship', question: 'كيف أضيف صلة قرابة؟', words: 'اضافة علاقة قرابة ربط شخصين اخ اخت', answer: 'اضغط «إضافة» ثم «صلة قرابة»، واختر الشخص الأول وصلته بالثاني ثم الشخص الثاني، وأرسل.', watch: 'relationship', add: 'relationship' },
  { id: 'event', question: 'كيف أضيف خبرًا؟', words: 'اضافة خبر مناسبة اخبار فرح زواج تخرج نجاح نشر', answer: 'أسهل طريقة: من الصفحة الرئيسية اضغط «عندك خبر؟ أضفه هنا»، واختر النوع ثم الشخص، ويُكتب العنوان وحده. ولنموذج فيه كل التفاصيل اضغط «إضافة» ثم «مناسبة جديدة».', watch: 'event', add: 'event' },
]

const filler = new Set(['كيف', 'ما', 'هل', 'في', 'من', 'على', 'الى', 'عن', 'انا', 'لا', 'لم', 'هو', 'هي', 'او', 'ثم', 'اريد', 'عاوز', 'داير', 'اين', 'ماذا', 'شنو', 'وين', 'لي'])
const stem = (word: string) => word.replace(/^(وال|بال|ال|لل)/, '').replace(/(ها|ات|ه|ي|ا)$/, '')
const tokens = (text: string) => normalizeArabicSearch(text).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((word) => word.length > 1 && !filler.has(word)).map(stem).filter((word) => word.length > 1)

const index = helpAnswers.map((item) => ({ item, question: new Set(tokens(item.question)), words: new Set(tokens(item.words)) }))

/** The best ready answer for a typed question, or null when nothing is close. */
export function findAnswer(text: string): HelpAnswer | null {
  const asked = [...new Set(tokens(text))]
  let best: HelpAnswer | null = null
  let bestScore = 0
  for (const entry of index) {
    const score = asked.reduce((sum, word) => sum + (entry.question.has(word) ? 3 : 0) + (entry.words.has(word) ? 2 : 0), 0)
    if (score > bestScore) { best = entry.item; bestScore = score }
  }
  return bestScore >= 2 ? best : null
}
