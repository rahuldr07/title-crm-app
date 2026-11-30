export interface TipBox {
  left: number
  top: number
  width: number
  height: number
}

interface Size {
  width: number
  height: number
}

const GAP = 6
const EDGE = 8
const LONGEST = 240
const CONTROL = 'button, a[href], [role="button"], [role="tab"], [role="switch"], [role="menuitem"], [role="option"], [role="radio"], [role="checkbox"], summary'

export function tipPlace(box: TipBox, tip: Size, view: Size, beside = false): { left: number; top: number } {
  const right = box.left + box.width + GAP
  if (beside && right + tip.width <= view.width - EDGE) {
    const middle = box.top + box.height / 2 - tip.height / 2
    return { left: right, top: Math.max(EDGE, Math.min(middle, view.height - tip.height - EDGE)) }
  }
  const centre = box.left + box.width / 2 - tip.width / 2
  const left = Math.max(EDGE, Math.min(centre, view.width - tip.width - EDGE))
  const above = box.top - tip.height - GAP
  const below = box.top + box.height + GAP
  const top = above >= EDGE ? above : below + tip.height <= view.height - EDGE ? below : EDGE
  return { left, top }
}

export const tipText = (raw: string | null | undefined): string => {
  const text = (raw ?? '').replace(/\s+/g, ' ').trim()
  return text.length > LONGEST ? `${text.slice(0, LONGEST - 1)}…` : text
}

function drawnText(el: Element): string {
  const doc = el.ownerDocument
  const walker = doc.createTreeWalker(el, 4)
  let text = ''
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement
    if (!parent || !node.nodeValue?.trim()) continue
    const r = parent.getBoundingClientRect()
    if (r.width > 2 && r.height > 2) text += node.nodeValue
  }
  return text.trim()
}

function cutShort(el: Element): boolean {
  if (!(el instanceof HTMLElement) || el.scrollWidth <= el.clientWidth + 1) return false
  return globalThis.getComputedStyle(el).textOverflow === 'ellipsis'
}

export function tipFor(target: Element): { el: Element; text: string; beside?: boolean } | null {
  const marked = target.closest('[data-tip]')
  if (marked) {
    if (marked.getAttribute('aria-expanded') === 'true') return null
    const text = tipText(marked.getAttribute('data-tip'))
    return text ? { el: marked, text, beside: marked.getAttribute('data-tip-side') === 'right' } : null
  }
  const control = target.closest(CONTROL)
  if (control?.closest('[data-tipped]') || control?.getAttribute('aria-expanded') === 'true') return null
  if (control && !control.hasAttribute('title') && !drawnText(control)) {
    const text = tipText(control.getAttribute('aria-label') ?? control.textContent)
    if (text) return { el: control, text }
  }
  let el: Element | null = target
  for (let depth = 0; el && depth < 4; depth += 1, el = el.parentElement) {
    if (cutShort(el)) {
      const text = tipText(el.textContent)
      return text ? { el, text } : null
    }
  }
  return null
}
