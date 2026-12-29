export const gazetteDates = () => {
  const date = new Date()
  const weekday = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long' }).format(date)
  const hijri = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(date)
  const gregorian = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(date)
  return { weekday, hijri, gregorian }
}

/** Newspaper nameplate shared by the front page and the news screen. */
export default function GazetteMasthead({ level = 'h2' }: { level?: 'h1' | 'h2' }) {
  const Heading = level
  const { weekday, hijri, gregorian } = gazetteDates()
  return (
    <header className="gazette-masthead">
      <Heading>أخبار البلد</Heading>
      <p><span>{hijri}</span><b>{weekday}</b><span>{gregorian}</span></p>
    </header>
  )
}
