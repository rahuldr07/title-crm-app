import { useEffect, useState, type RefObject } from 'react'

export function useStickToPage(box: RefObject<HTMLElement | null>, fill: boolean | undefined, watch: unknown): boolean {
  const [fits, setFits] = useState(false)
  useEffect(() => {
    const el = box.current
    const table = el?.firstElementChild
    if (!el || !(table instanceof HTMLElement)) return
    const check = () => setFits(!fill && !el.closest('.tf-fill') && table.offsetWidth <= el.clientWidth + 1)
    check()
    const seen = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check)
    seen?.observe(el)
    seen?.observe(table)
    return () => seen?.disconnect()
  }, [box, fill, watch])
  return fits
}
