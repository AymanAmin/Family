import { useState } from 'react'
import { readAppearance, saveAppearance, type Appearance } from '../lib/appearance'

const options: Array<{ value: Appearance; label: string }> = [
  { value: 'light', label: 'نهاري' },
  { value: 'dark', label: 'ليلي' },
  { value: 'auto', label: 'حسب الجهاز' },
]

export default function AppearanceSetting() {
  const [value, setValue] = useState<Appearance>(readAppearance)
  return (
    <section className="appearance-card">
      <strong id="appearance-label">مظهر التطبيق</strong>
      <div className="segmented-control" role="radiogroup" aria-labelledby="appearance-label">
        {options.map((option) => <button key={option.value} type="button" role="radio" aria-checked={value === option.value} className={value === option.value ? 'active' : ''} onClick={() => { setValue(option.value); saveAppearance(option.value) }}>{option.label}</button>)}
      </div>
    </section>
  )
}
