import { useLayoutEffect, useRef, useState } from 'react'
import { DOCK_ROOM, docsKept, keepDocs } from '@/shared/lib/docView'

export const LIST_ID = 'inbox-list'

export function listFold(room: number, rem: number, kept: boolean | null): { rail: boolean; shown: boolean } {
  const rail = room >= DOCK_ROOM.railRem * rem
  const roomy = room >= (DOCK_ROOM.listRem + DOCK_ROOM.reviewRem + 2) * rem + DOCK_ROOM.readablePx
  return { rail, shown: !rail || (kept ?? roomy) }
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

  const { rail, shown } = listFold(room, parseFloat(getComputedStyle(document.documentElement).fontSize) || 16, kept)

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
    keepDocs(personId, { list: show })
    setKept(show)
    turned.current = show
  }

  return { frame, shown, rail, fold }
}
