export function focusField(label: string): void {
  setTimeout(() => {
    const all = [...document.querySelectorAll<HTMLLabelElement>('[role="dialog"] label')]
    const target = all.find((l) => l.textContent?.trim().startsWith(label))
    const el = target?.htmlFor ? document.getElementById(target.htmlFor) : null
    el?.scrollIntoView({ block: 'center' })
    el?.focus()
  }, 80)
}
