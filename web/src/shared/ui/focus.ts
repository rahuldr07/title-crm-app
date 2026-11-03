export function focusElement(el: HTMLElement | null) {
  if (!el) return
  el.scrollIntoView({ block: 'start', behavior: 'smooth' })
  el.classList.add('is-lit')
  setTimeout(() => el.classList.remove('is-lit'), 1500)
}

export const focusSection = (id: string) => focusElement(document.getElementById(id))

export function stepFocus(box: HTMLElement | null, selector: string, by: 1 | -1) {
  const all = [...(box?.querySelectorAll<HTMLElement>(selector) ?? [])]
  const at = all.findIndex((el) => el.contains(document.activeElement))
  const to = at < 0 ? (by > 0 ? 0 : all.length - 1) : Math.min(all.length - 1, Math.max(0, at + by))
  all[to]?.focus()
}
