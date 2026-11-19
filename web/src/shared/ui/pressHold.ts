const inDialog = (t: EventTarget | null): boolean => t instanceof Element && t.closest(':is([role="dialog"], [role="alertdialog"]):not([data-state="closed"])') !== null

let pressedInDialog = -Infinity

export function notePress(e: PointerEvent): void {
  if (inDialog(e.target)) pressedInDialog = e.timeStamp
}

export function holdPageBeneath(): void {
  if (performance.now() - pressedInDialog > 1000) return
  const stop = (e: Event) => {
    if (inDialog(e.target)) return
    e.preventDefault()
    e.stopPropagation()
  }
  const kinds = ['click', 'pointerdown', 'pointerup'] as const
  for (const k of kinds) window.addEventListener(k, stop, true)
  window.setTimeout(() => {
    for (const k of kinds) window.removeEventListener(k, stop, true)
  }, 400)
}
