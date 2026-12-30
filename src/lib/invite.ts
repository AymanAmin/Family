import { cleanUrl, openShare } from '../share/ShareSheet'
import { supabase } from './supabase'

/** A picture and a message that lead straight to "who are you in the register?". */
export function inviteFamily() {
  openShare({
    title: 'ادعُ أهلك',
    text: 'هل اسمك في سجل البلد؟ ابحث عن اسمك وساعدنا نكمل شجرة الأهل. أسئلة قصيرة، وتبدأ بلا حساب:',
    url: cleanUrl('#/home', { family: '1' }),
    fileName: 'دعوة-سجل-البلد',
    render: async () => {
      const { data } = await supabase!.rpc('get_public_platform_stats')
      const row = (Array.isArray(data) ? data[0] : data) as { approved_people?: number } | null
      return (await import('../share/cards')).inviteCard(Number(row?.approved_people ?? 0))
    },
  })
}
