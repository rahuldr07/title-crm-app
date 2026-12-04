import { useLayoutEffect, useRef, useState } from 'react'
import { docsKept, keepDocs } from '@/shared/lib/docView'

export const LIST_ID = 'inbox-list'

const FORM_PX = 450

type Kept = { roomy: boolean; shown: boolean } | null

export function listFold(room: number, rem: number, kept: Kept): { rail: boolean; roomy: boolean; shown: boolean } {
  const rail = room >= 52 * rem
  const roomy = !rail || room >= 45 * rem + FORM_PX + 2 * rem
  return { rail, roomy, shown: !rail || (kept && kept.roomy === roomy ? kept.shown : roomy) }
}

export function useListFold(personId: string) {
  const frame = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(0)
  const [kept, setKept] = useState(() => docsKept(personId).list)
  const turned = useRef<boolean | null>(null)

  useLayoutEffect(() => {
    const box = frame.current
    if (!box) return
    setRoom(box.getBoundingClientRect().width)
    const seen = new ResizeObserver(() => setRoom(box.getBoundingClientRect().width))
    seen.observe(box)
    return () => seen.disconnect()
  }, [])

  const { rail, roomy, shown } = listFold(room, parseFloat(getComputedStyle(document.documentElement).fontSize) || 16, kept)

  useLayoutEffect(() => {
    const list = document.getElementById(LIST_ID)
    const asked = turned.current
    turned.current = null
    const lost = !shown && !!list?.contains(document.activeElement)
    if (asked === null && !lost) return
    const to = shown ? list?.querySelector<HTMLElement>('[aria-current]') : document.querySelector<HTMLElement>('[data-unfold]')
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
