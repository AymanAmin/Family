export type Appearance = 'light' | 'dark' | 'auto'

const STORAGE_KEY = 'sila-appearance'
const systemDark = window.matchMedia('(prefers-color-scheme: dark)')

export function readAppearance(): Appearance {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return value === 'dark' || value === 'auto' ? value : 'light'
  } catch {
    return 'light'
  }
}

export function applyAppearance(value: Appearance = readAppearance()): void {
  const dark = value === 'dark' || (value === 'auto' && systemDark.matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0f2c3c' : '#14506E')
}

export function saveAppearance(value: Appearance): void {
  try { localStorage.setItem(STORAGE_KEY, value) } catch { /* private mode: applies to this visit only */ }
  applyAppearance(value)
}

applyAppearance()
systemDark.addEventListener('change', () => applyAppearance())
