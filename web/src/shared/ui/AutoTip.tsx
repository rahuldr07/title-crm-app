import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { tipFor, tipPlace, type TipBox } from '@/shared/lib/autoTip'

interface Shown {
  text: string
  box: TipBox
  beside: boolean
}

const WAIT = 350

const boxOf = (el: Element): TipBox => {
  const r = el.getBoundingClientRect()
  return { left: r.left, top: r.top, width: r.width, height: r.height }
}

export function AutoTip() {
  const [shown, setShown] = useState<Shown | null>(null)
  const tip = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let timer = 0
    let over: Element | null = null
    const hide = () => {
      window.clearTimeout(timer)
      over = null
      setShown(null)
    }
    const show = (target: EventTarget | null, wait: number) => {
      const found = target instanceof Element ? tipFor(target) : null
      if (!found) return hide()
      if (found.el === over) return
      window.clearTimeout(timer)
      over = found.el
      setShown(null)
      timer = window.setTimeout(() => {
        if (found.el.isConnected) setShown({ text: found.text, box: boxOf(found.el), beside: found.beside === true })
      }, wait)
    }
    const onOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      show(e.target, WAIT)
    }
    const onFocus = (e: FocusEvent) => {
      if (e.target instanceof Element && e.target.matches(':focus-visible')) show(e.target, 0)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide()
    }
    const doc = globalThis.document
    doc.addEventListener('pointerover', onOver)
    doc.addEventListener('pointerdown', hide)
    doc.addEventListener('focusin', onFocus)
    doc.addEventListener('focusout', hide)
    doc.addEventListener('keydown', onKey)
    doc.addEventListener('scroll', hide, true)
    doc.documentElement.addEventListener('pointerleave', hide)
    return () => {
      window.clearTimeout(timer)
      doc.removeEventListener('pointerover', onOver)
      doc.removeEventListener('pointerdown', hide)
      doc.removeEventListener('focusin', onFocus)
      doc.removeEventListener('focusout', hide)
      doc.removeEventListener('keydown', onKey)
      doc.removeEventListener('scroll', hide, true)
      doc.documentElement.removeEventListener('pointerleave', hide)
    }
  }, [])

  useLayoutEffect(() => {
    const el = tip.current
    if (!el || !shown) return
    const at = tipPlace(shown.box, { width: el.offsetWidth, height: el.offsetHeight }, { width: globalThis.innerWidth, height: globalThis.innerHeight }, shown.beside)
    el.style.left = `${at.left}px`
    el.style.top = `${at.top}px`
    el.style.visibility = 'visible'
  }, [shown])

  if (!shown) return null
  return createPortal(
    <div ref={tip} aria-hidden="true" className="tf-tooltip pointer-events-none fixed z-70 wrap-anywhere print:hidden" style={{ left: 0, top: 0, visibility: 'hidden' }}>
      {shown.text}
    </div>,
    globalThis.document.body,
  )
}
