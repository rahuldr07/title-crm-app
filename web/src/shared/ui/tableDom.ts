import { useEffect, useRef } from 'react'

export function shows(n: Element): boolean {
  const style = getComputedStyle(n)
  if (style.display === 'contents') return [...n.children].some(shows)
  return style.position !== 'fixed' && style.position !== 'absolute' && n.getBoundingClientRect().height > 1
}

export function useSentinel(on: boolean, more: () => void, again: number) {
  const el = useRef<HTMLDivElement>(null)
  const go = useRef(more)
  useEffect(() => {
    go.current = more
  })
  useEffect(() => {
    const target = el.current
    if (!target || !on) return
    const watch = new IntersectionObserver(([hit]) => hit?.isIntersecting && go.current(), { rootMargin: '240px' })
    watch.observe(target)
    return () => watch.disconnect()
  }, [on, again])
  return el
}
