/** Opens a home destination through its own tile, the one place that knows how to navigate there. */
export function openHomeHub(action: 'families' | 'people' | 'news' | 'ancestors') {
  document.querySelector<HTMLButtonElement>(`.home-hub-tile[data-hub-action="${action}"]`)?.click()
}
