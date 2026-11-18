import { useEffect, useState, type RefObject } from 'react'

export function useHeadLifted(box: RefObject<HTMLElement | null>, onPage: boolean, watch: unknown): boolean {
  const [lifted, setLifted] = useState(false)
  useEffect(() => {
    const el = box.current
    const head = el?.querySelector('thead th')
    if (!el || !head) return
    const table = head.closest('table')
    const gap = table ? parseFloat(getComputedStyle(table).borderSpacing.split(' ').pop() ?? '0') || 0 : 0
    const check = () => setLifted(onPage ? head.getBoundingClientRect().top - (table ?? el).getBoundingClientRect().top - gap > 0.5 : el.scrollTop > 0)
    check()
    const target = onPage ? window : el
    target.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check)
    return () => {
      target.removeEventListener('scroll', check)
      window.removeEventListener('resize', check)
    }
  }, [box, onPage, watch])
  return lifted
}
