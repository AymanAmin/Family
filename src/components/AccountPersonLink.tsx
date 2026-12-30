import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Portrait } from './Heritage'
import PeoplePicker from './PeoplePicker'

export type AccountLink = {
  user_id: string
  person_id: string | null
  person_name: string | null
  person_gender: string | null
  suggested_person_id: string | null
  suggested_person_name: string | null
  suggested_person_gender: string | null
}

const messages: Record<string, string> = {
  PERSON_ALREADY_LINKED: 'هذا الملف مربوط بحساب آخر. فك ذلك الربط أولًا.',
  PERSON_NOT_APPROVED: 'هذا الملف غير معتمد بعد، فلا يمكن ربطه.',
  ACCOUNT_NOT_FOUND: 'هذا الحساب غير نشط أو لم يعد موجودًا.',
  NOT_PRIMARY_ADMIN: 'الربط متاح للمدير الأعلى فقط.',
}

/** Links of the listed accounts. Stays empty for anyone but the primary administrator. */
export function useAccountLinks(userIds: string[]) {
  const [links, setLinks] = useState<Map<string, AccountLink>>(() => new Map())
  const key = userIds.join(',')
  const reload = useCallback(async () => {
    if (!supabase || !key) return
    const { data, error } = await supabase.rpc('list_account_person_links_v1', { p_user_ids: key.split(',') })
    if (!error) setLinks(new Map(((data ?? []) as AccountLink[]).map((link) => [link.user_id, link])))
  }, [key])
  useEffect(() => { void reload() }, [reload])
  return useMemo(() => ({ links, reload }), [links, reload])
}

type Choice = { id: string | null; name: string }

export default function AccountPersonLink({ link, accountName, onChanged }: { link?: AccountLink; accountName: string; onChanged: () => Promise<void> }) {
  const [choosing, setChoosing] = useState(false)
  const [pickedId, setPickedId] = useState('')
  const [choice, setChoice] = useState<Choice | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  if (!link) return null

  async function confirm() {
    if (!supabase || !choice) return
    setBusy(true)
    setMessage('')
    const { error } = await supabase.rpc('set_account_person_link_v1', { p_user_id: link!.user_id, p_person_id: choice.id })
    if (error) {
      setBusy(false)
      setMessage(Object.entries(messages).find(([code]) => error.message.includes(code))?.[1] ?? 'تعذر حفظ الربط الآن. حاول مرة أخرى.')
      return
    }
    await onChanged()
    setBusy(false)
    setChoice(null)
    setChoosing(false)
    setPickedId('')
  }

  async function pick(id: string) {
    setPickedId(id)
    setMessage('')
    if (!id || !supabase) return setChoice(null)
    const { data } = await supabase.from('people').select('full_name').eq('id', id).maybeSingle()
    setChoice({ id, name: data?.full_name ?? 'الشخص المختار' })
  }

  return <div className="person-link">
    <div className="person-link-state">
      {link.person_id
        ? <><Portrait className="person-link-face" gender={link.person_gender} name={link.person_name ?? ''} /><span><small>مربوط بملف</small><strong>{link.person_name}</strong></span></>
        : <span><strong>غير مربوط بملف</strong></span>}
    </div>

    {choice ? <div className="person-link-confirm">
      <p>{choice.id
        ? <>ربط حساب «{accountName}» بملف <b>«{choice.name}»</b>؟ سيحصل على علامة التوثيق، ويظهر اسمه في صفحة الشكر إن كانت له إضافات.</>
        : <>فك ربط حساب «{accountName}» عن ملف <b>«{choice.name}»</b>؟ إضافاته تبقى كما هي.</>}</p>
      <div><button className="primary" type="button" disabled={busy} onClick={() => void confirm()}>{busy ? 'جارٍ الحفظ…' : choice.id ? 'نعم، اربط' : 'نعم، فك الربط'}</button>
        <button type="button" disabled={busy} onClick={() => { setChoice(null); setPickedId(''); setMessage('') }}>إلغاء</button></div>
    </div> : <>
      {!link.person_id && link.suggested_person_id && <button className="person-link-suggestion" type="button" onClick={() => setChoice({ id: link.suggested_person_id, name: link.suggested_person_name ?? '' })}>
        <Portrait className="person-link-face" gender={link.suggested_person_gender} name={link.suggested_person_name ?? ''} />
        <span><small>ملف بالاسم نفسه</small><strong>{link.suggested_person_name}</strong></span><em>ربط</em>
      </button>}
      {choosing ? <PeoplePicker label="ابحث عن ملف الشخص" value={pickedId} onChange={(id) => void pick(id)} searchMode="broad" /> : <div className="person-link-actions">
        <button type="button" onClick={() => setChoosing(true)}>{link.person_id ? 'تغيير الملف' : link.suggested_person_id ? 'اختيار ملف آخر' : 'ربط بملف'}</button>
        {link.person_id && <button type="button" onClick={() => setChoice({ id: null, name: link.person_name ?? '' })}>فك الربط</button>}
      </div>}
    </>}
    {message && <p className="person-link-error" role="alert">{message}</p>}
  </div>
}
