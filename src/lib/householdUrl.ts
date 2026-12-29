export function householdShareUrl(householdId: string): string {
  const url = new URL(window.location.href)
  url.searchParams.set('household', householdId)
  url.hash = '#/home'
  return url.toString()
}

export function householdIdFromLocation(): string {
  return new URL(window.location.href).searchParams.get('household')?.trim() ?? ''
}

export function clearHouseholdShareParam(): void {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('household')) return
  url.searchParams.delete('household')
  const next = `${url.pathname}${url.search}${url.hash}`
  window.history.replaceState(window.history.state, document.title, next)
}
