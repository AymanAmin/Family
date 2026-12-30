import { useState } from 'react'
import { supabase } from '../lib/supabase'

async function removeFiles(userId: string) {
  for (const bucket of ['memory-audio', 'memory-photos']) {
    for (;;) {
      const { data, error } = await supabase!.storage.from(bucket).list(userId, { limit: 100 })
      if (error) throw error
      if (!data?.length) break
      const { data: gone, error: failure } = await supabase!.storage.from(bucket).remove(data.map((file) => `${userId}/${file.name}`))
      if (failure) throw failure
      if (!gone?.length) throw new Error('files were not removed')
    }
  }
}

export default function DeleteAccount({ userId, primaryAdmin }: { userId: string; primaryAdmin: boolean }) {
  const [open, setOpen] = useState(false)
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (primaryAdmin) return null

  async function remove() {
    setBusy(true)
    setError('')
    try {
      await removeFiles(userId)
      const { error: failure } = await supabase!.rpc('delete_my_account_v1')
      if (failure) throw failure
      await supabase!.auth.signOut({ scope: 'local' })
      window.location.assign(import.meta.env.BASE_URL)
    } catch (failure) {
      console.error('account not deleted', failure)
      setError('تعذر حذف الحساب. تأكد من الاتصال وحاول مرة أخرى.')
      setBusy(false)
    }
  }

  return <div className="delete-account">
    {!open ? <button type="button" onClick={() => setOpen(true)}>احذف حسابي</button> : <>
      <h2>حذف الحساب نهائيًا</h2>
      <p><b>يُحذف:</b> بريدك واسمك وكلمة مرورك، وربط حسابك بسجلك، وطلباتك وإشعاراتك وتعليقاتك، وذكرياتك بصورها وتسجيلاتها.</p>
      <p><b>يبقى:</b> أسماء الأشخاص والصلات والأخبار المنشورة التي أضفتها، لأنها من سجل البلد، لكن دون ذكر اسمك.</p>
      <label><span>اكتب كلمة «حذف» للتأكيد</span><input value={word} autoComplete="off" onChange={(event) => setWord(event.target.value)} /></label>
      {error && <div className="context-sheet-error" role="alert">{error}</div>}
      <div><button type="button" disabled={busy} onClick={() => { setOpen(false); setWord('') }}>تراجع</button><button className="is-danger" type="button" disabled={busy || word.trim() !== 'حذف'} onClick={() => void remove()}>{busy ? 'جارٍ الحذف…' : 'احذف حسابي'}</button></div>
    </>}
  </div>
}
