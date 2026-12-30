/** The three add forms, and adding a relative from inside a person's page. */
export type HelpForm = 'person' | 'relationship' | 'event'
export type HelpTopic = HelpForm | 'profile'
export type HelpRelative = 'father' | 'son' | 'wife' | 'husband'

/** Asks the add menu to open one of the real forms. */
export const ADD_EVENT = 'sila:add'
export const HELP_EVENT = 'sila:help'
const PARAM = 'help'
const topics: HelpTopic[] = ['person', 'profile', 'relationship', 'event']

// A parameter of its own: "screen" belongs to the add form, which stays open (and filled in) underneath.
export function helpTopic(): HelpTopic | null {
  const value = new URL(window.location.href).searchParams.get(PARAM)
  return value === null ? null : topics.find((topic) => topic === value) ?? 'person'
}

export function openHelp(topic: HelpTopic = 'person') {
  const url = new URL(window.location.href)
  url.searchParams.set(PARAM, topic)
  const state = window.history.state && typeof window.history.state === 'object' ? window.history.state : {}
  const depth = typeof state.__familyDepth === 'number' ? state.__familyDepth : 0
  window.history.pushState({ ...state, __familyApp: true, __familyDepth: depth + 1, __familyScrollY: 0, __silaHelp: true }, '', url.toString())
  window.dispatchEvent(new Event(HELP_EVENT))
}

/** Removes the page without moving in history, for when another screen is about to open. */
export function dropHelp() {
  const url = new URL(window.location.href)
  url.searchParams.delete(PARAM)
  window.history.replaceState(window.history.state, '', url.toString())
  window.dispatchEvent(new Event(HELP_EVENT))
}

export function closeHelp() {
  if (window.history.state?.__silaHelp) window.history.back()
  else dropHelp()
}
