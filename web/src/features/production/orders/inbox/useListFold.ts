import { useEffect, useRef, useState } from 'react'
import { docsKept, keepDocs } from '@/shared/lib/docView'

export const LIST_ID = 'inbox-list'

const FORM_PX = 450

export function useListFold(personId: string) {
  const frame = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(0)
  const [kept, setKept] = useState(() => docsKept(personId).list)
  const turned = useRef<boolean | null>(null)

  useEffect(() => {
    const box = frame.current
    if (!box) return
    const seen = new ResizeObserver(() => setRoom(box.getBoundingClientRect().width))
    seen.observe(box)
    return () => seen.disconnect()
  }, [])

  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const rail = room >= 52 * rem
  const roomy = !rail || room >= 45 * rem + FORM_PX + 2 * rem
  const shown = kept && kept.roomy === roomy ? kept.shown : roomy

  useEffect(() => {
    if (turned.current === null) return
    const to = turned.current ? document.querySelector<HTMLElement>(`#${LIST_ID} [aria-current]`) : document.querySelector<HTMLElement>('[data-unfold]')
    turned.current = null
    to?.focus()
  }, [shown])

  const fold = (show: boolean) => {
    const list = { roomy, shown: show }
    keepDocs(personId, { list })
    setKept(list)
    turned.current = show
  }

  return { frame, shown, rail, fold }
}
