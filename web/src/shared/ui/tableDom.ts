
export function shows(n: Element): boolean {
  const style = getComputedStyle(n)
  if (style.display === 'contents') return [...n.children].some(shows)
  return style.position !== 'fixed' && style.position !== 'absolute' && n.getBoundingClientRect().height > 1
}
