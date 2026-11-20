import { useEffect, useRef, useState, type RefObject } from 'react'
import { chunksOf, grownBy, type Grown } from '@/shared/lib/tableGrid'

export function shows(n: Element): boolean {
  const style = getComputedStyle(n)
  if (style.display === 'contents') return [...n.children].some(shows)
  return style.position !== 'fixed' && style.position !== 'absolute' && n.getBoundingClientRect().height > 1
}

export function useGrow(key: string) {
  const [state, set] = useState<Grown>({ key, n: 1 })
  const chunks = chunksOf(state, key)
  return { chunks, bump: () => set(grownBy(key, chunks)), setChunks: (n: number, forKey = key) => set({ key: forKey, n }) }
}

export function useSentinel(on: boolean, more: () => void, again: number, root: RefObject<Element | null> | null) {
  const el = useRef<HTMLDivElement>(null)
  const go = useRef(more)
  useEffect(() => {
    go.current = more
  })
  useEffect(() => {
    const target = el.current
    if (!target || !on) return
    const watch = new IntersectionObserver(([hit]) => hit?.isIntersecting && go.current(), { root: root?.current ?? null, rootMargin: '240px' })
    watch.observe(target)
    return () => watch.disconnect()
  }, [on, again, root])
  return el
}
