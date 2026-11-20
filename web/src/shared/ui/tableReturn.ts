import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { SortingState } from '@tanstack/react-table'
import type { DataRow } from './DataTable'

export interface Back {
  key: string
  page: number
  chunks: number
  sort: SortingState
  top: number
  win: number
  row: string
  pos: number
  at: number
}

const KEEP_MS = 600_000
const UI_ONLY = ['peek']

export const returnKey = (path: string, search: string, noun: string): string => {
  const query = new URLSearchParams(search)
  UI_ONLY.forEach((k) => query.delete(k))
  return `${path}?${query.toString()}|${noun}`
}

const keyOf = (noun: string) => returnKey(window.location.pathname, window.location.search, noun)

const rowEls = () => [...document.querySelectorAll<HTMLElement>('[data-row-id]')]

export interface Where {
  page: number
  chunks: number
  sort: SortingState
  report: () => void
}

const slot: { back?: Back | undefined } = {}

export const noteBack = (b: Back): void => {
  slot.back = b
}

export const takeBack = (key: string, at: number): Back | undefined => {
  const b = slot.back
  if (!b || b.key !== key || at - b.at > KEEP_MS) return undefined
  slot.back = undefined
  return b
}

export function useNoteOnOpen(rowsIn: DataRow[], noun: string, box: RefObject<HTMLDivElement | null>) {
  const where = useRef<Where>({ page: 0, chunks: 1, sort: [], report: () => undefined })
  const track = useCallback((now: Where) => {
    where.current = now
  }, [])
  const rows = useMemo(
    () =>
      rowsIn.map((r) => {
        const open = r.onClick
        if (!open) return r
        return {
          ...r,
          onClick: () => {
            const { page, chunks, sort, report } = where.current
            noteBack({ key: keyOf(noun), page, chunks, sort, top: box.current?.scrollTop ?? 0, win: window.scrollY, row: r.id, pos: rowEls().findIndex((el) => el.dataset.rowId === r.id), at: performance.now() })
            report()
            open()
          },
        }
      }),
    [rowsIn, noun, box],
  )
  return { rows, track }
}

export function useFlash() {
  const [flash, setFlash] = useState<string>()
  useEffect(() => {
    if (!flash) return
    const t = setTimeout(() => setFlash(undefined), 2400)
    return () => clearTimeout(t)
  }, [flash])
  return [flash, setFlash] as const
}

export function useRestoreOnReturn(x: {
  noun: string
  ready: boolean
  box: RefObject<HTMLDivElement | null>
  track: (now: Where) => void
  now: Where
  apply: (b: Back) => void
  hush: () => void
  flash: (id: string) => void
}) {
  const { noun, ready, box, track, now, apply, hush, flash } = x
  const done = useRef(false)
  const alive = useRef(false)
  useEffect(() => {
    track(now)
  })
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    if (!ready || done.current) return
    done.current = true
    const b = takeBack(keyOf(noun), performance.now())
    if (!b) return
    if (b.page > 0 || b.chunks > 1) hush()
    apply(b)
    setTimeout(() => {
      if (!alive.current) return
      if (box.current) box.current.scrollTop = b.top
      window.scrollTo(0, b.win)
      const rows = rowEls()
      const el = rows.find((r) => r.dataset.rowId === b.row) ?? rows[Math.min(b.pos, rows.length - 1)]
      if (!el) return box.current?.focus({ preventScroll: true })
      if (el.dataset.rowId === b.row) flash(b.row)
      const target = el.matches('tr') ? el : (el.querySelector<HTMLElement>('.tf-cards__open') ?? el)
      target.focus({ preventScroll: true })
    }, 80)
  }, [ready, noun, box, apply, hush, flash])
}
