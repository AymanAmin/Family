/**
 * Last seen public data, kept on the device so a screen opens with content at once
 * and refreshes behind it. Store approved, public rows only.
 */
const PREFIX = 'sila-data:1:'
const MAX_AGE = 7 * 24 * 60 * 60 * 1000

export function readSaved<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(PREFIX + key)
    if (!raw) return null
    const saved = JSON.parse(raw) as { at: number; value: T }
    return Date.now() - saved.at < MAX_AGE ? saved.value : null
  } catch {
    return null
  }
}

export function save(key: string, value: unknown) {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), value }))
  } catch {
    // Private mode or full storage: the screen simply loads from the network next time.
  }
}
