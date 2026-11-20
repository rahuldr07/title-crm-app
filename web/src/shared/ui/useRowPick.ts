import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { cellText, isGridKey, keepSelected, rangeIds, toTsv, type TableFeatures } from '@/shared/lib/tableGrid'
import type { DataRow } from './DataTable'
import { toast } from './toasts'

export function useRowPick({
  on,
  inOrder,
  pageRows,
  box,
  noun,
  head,
  pickCells,
  say,
  more,
}: {
  on: TableFeatures
  inOrder: DataRow[]
  pageRows: DataRow[]
  box: RefObject<HTMLDivElement | null>
  noun: string
  head: string[]
  pickCells: (r: DataRow) => string[]
  say: (text: string) => void
  more: (() => void) | undefined
}) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [anchor, setAnchor] = useState<string>()
  const [cursor, setCursor] = useState<number>()
  const live = on.select ? keepSelected(picked, inOrder.map((r) => r.id)) : new Set<string>()
  const pageIds = pageRows.map((r) => r.id)
  const at = cursor === undefined ? undefined : Math.min(cursor, pageRows.length - 1)
  const all = live.size > 0 && live.size === inOrder.length
  const pick = (ids: string[], to: boolean) =>
    setPicked(() => {
      const next = new Set(live)
      ids.forEach((id) => (to ? next.add(id) : next.delete(id)))
      return next
    })
  const tick = (id: string, range: boolean) => {
    if (range && anchor) pick(rangeIds(pageIds, anchor, id), true)
    else pick([id], !live.has(id))
    setAnchor(id)
  }
  const copy = () => {
    const chosen = inOrder.filter((r) => live.has(r.id))
    const sheet = toTsv(head, chosen.map(pickCells))
    navigator.clipboard.writeText(sheet).then(
      () => toast({ tone: 'ok', title: `Copied ${chosen.length} ${noun}` }),
      () => toast({ tone: 'err', title: 'Could not copy', text: 'Your browser blocked the clipboard.' }),
    )
  }
  const waiting = useRef(false)
  const move = (to: number, extend: boolean) => {
    if (to > pageRows.length - 1 && more) {
      waiting.current = true
      more()
      return
    }
    const n = Math.max(0, Math.min(pageRows.length - 1, to))
    const r = pageRows[n]
    if (!r) return
    setCursor(n)
    say(`Row ${n + 1} of ${pageRows.length}: ${r.label ?? cellText(r.c[0])}`)
    if (extend && on.select) {
      pick(rangeIds(pageIds, anchor ?? r.id, r.id), true)
      setAnchor((a) => a ?? r.id)
    }
    box.current?.querySelectorAll('tbody tr[data-row-id]')[n]?.scrollIntoView?.({ block: 'nearest' })
  }
  const step = useRef(move)
  useEffect(() => {
    step.current = move
  })
  useEffect(() => {
    if (waiting.current && cursor !== undefined) {
      waiting.current = false
      step.current(cursor + 1, false)
    }
  }, [pageRows.length, cursor])
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!on.keys || !isGridKey(e)) return
    const r = at === undefined ? undefined : pageRows[at]
    if (e.key === 'ArrowDown') move(at === undefined ? 0 : at + 1, e.shiftKey)
    else if (e.key === 'ArrowUp') move(at === undefined ? 0 : at - 1, e.shiftKey)
    else if (e.key === 'Home') move(0, e.shiftKey)
    else if (e.key === 'End') move(pageRows.length - 1, e.shiftKey)
    else if (e.key === ' ' && r && on.select) tick(r.id, false)
    else if (e.key === 'Enter' && r?.onClick) r.onClick()
    else if (e.key === 'Escape' && live.size) setPicked(new Set())
    else return
    e.preventDefault()
  }
  return { live, all, at, tick, setPicked, copy, keys, inOrder }
}
