import { useEffect, useMemo, useRef, type RefObject } from 'react'
import type { DataRow } from './DataTable'

interface Back {
  key: string
  page: number
  chunks: number
  top: number
  win: number
  row: string
  at: number
}

const KEEP_MS = 600_000
let last: Back | undefined

const keyOf = (noun: string) => `${window.location.pathname}${window.location.search}|${noun}`

export interface Where {
  page: number
  chunks: number
}

export function useNoteOnOpen(rows: DataRow[], noun: string, box: RefObject<HTMLDivElement | null>, where: RefObject<Where>): DataRow[] {
  return useMemo(
    () =>
      rows.map((r) => {
        const open = r.onClick
        if (!open) return r
        return {
          ...r,
          onClick: () => {
            last = { key: keyOf(noun), ...where.current, top: box.current?.scrollTop ?? 0, win: window.scrollY, row: r.id, at: performance.now() }
            open()
          },
        }
      }),
    [rows, noun, box, where],
  )
}

export function useRestoreOnReturn(x: {
  noun: string
  ready: boolean
  box: RefObject<HTMLDivElement | null>
  controlled: boolean
  setPage: (i: number) => void
  setChunks: (n: number) => void
}) {
  const { noun, ready, box, controlled, setPage, setChunks } = x
  const done = useRef(false)
  useEffect(() => {
    if (!ready || done.current) return
    done.current = true
    const b = last
    if (!b || b.key !== keyOf(noun) || performance.now() - b.at > KEEP_MS) return
    last = undefined
    if (!controlled) setPage(b.page)
    setChunks(b.chunks)
    setTimeout(() => {
      if (box.current) box.current.scrollTop = b.top
      window.scrollTo(0, b.win)
      const el = document.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(b.row)}"]`)
      if (!el) return
      el.classList.add('is-back')
      setTimeout(() => el.classList.remove('is-back'), 2400)
      const target = el.matches('tr') ? el : (el.querySelector<HTMLElement>('.tf-cards__open') ?? el)
      target.focus({ preventScroll: true })
    }, 80)
  }, [ready, noun, box, controlled, setPage, setChunks])
}
