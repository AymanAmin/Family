/**
 * Writes that touch the DOM only when the value really changes.
 * The enhancer scripts run from MutationObservers, and an unconditional write
 * (even of the same class or text) wakes every observer again on each frame.
 */
export function setClass(element: Element, name: string, on: boolean) {
  if (element.classList.contains(name) !== on) element.classList.toggle(name, on)
}

export function setAttr(element: Element, name: string, value: string) {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value)
}

export function setText(element: Element | null, value: string) {
  if (element && element.textContent !== value) element.textContent = value
}
