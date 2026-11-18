export function focusPart(id: string, scroll = false): void {
  const root = document.getElementById(id)
  if (!root) return
  const target = root.querySelector<HTMLElement>('h2') ?? root.querySelector<HTMLElement>('[role="status"]') ?? root
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
  if (scroll) root.scrollIntoView({ block: 'start' })
  target.focus({ preventScroll: !scroll })
}

export const focusSoon = (id: string): void => void requestAnimationFrame(() => focusPart(id))
