import { useEffect, useState, type RefObject } from 'react'

export function useMoreRight(box: RefObject<HTMLElement | null>, watch: unknown): boolean {
  const [more, setMore] = useState(false)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const check = () => {
      const pin = el.querySelector<HTMLElement>(':scope > table > thead .tf-cell-pin')
      if (pin) el.parentElement?.style.setProperty('--pin-w', `${pin.offsetWidth}px`)
      el.parentElement?.toggleAttribute('data-scrolled', el.scrollLeft > 0)
      setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 2)
    }
    check()
    el.addEventListener('scroll', check, { passive: true })
    const seen = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check)
    seen?.observe(el)
    if (el.firstElementChild) seen?.observe(el.firstElementChild)
    return () => {
      el.removeEventListener('scroll', check)
      seen?.disconnect()
    }
  }, [box, watch])
  return more
}
