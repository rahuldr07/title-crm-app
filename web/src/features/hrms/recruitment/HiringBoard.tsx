import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Kanban } from '@/shared/ui/Kanban'
import type { MoveResult } from '@/shared/lib/kanban'
import type { KanbanColumn } from '@/shared/ui/KanbanParts'
import { Btn } from '@/shared/ui/Button'
import { Inline, Note } from '@/shared/ui/Layout'

export interface BoardProps<T> {
  label: string
  columns: KanbanColumn[]
  items: readonly T[]
  idOf: (t: T) => string
  columnOf: (t: T) => string
  nameOf: (t: T) => string
  renderCard: (t: T) => ReactNode
  canMove: (t: T, to: string) => string | null
  onMove: (t: T, to: string) => MoveResult | Promise<MoveResult>
  fill?: boolean
}

export function HiringBoard<T>({ label, columns, items, idOf, columnOf, nameOf, renderCard, canMove, onMove, fill = true }: BoardProps<T>) {
  const box = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(false)
  useLayoutEffect(() => {
    const board = box.current?.querySelector<HTMLElement>('.tf-board')
    if (!board) return
    const check = () => setWide(board.scrollWidth > board.clientWidth + 1)
    check()
    const watch = new ResizeObserver(check)
    watch.observe(board)
    return () => watch.disconnect()
  }, [columns.length, items.length])
  const last = columns.at(-1)?.label ?? 'the last stage'
  const slide = (to: 'start' | 'end') => {
    const board = box.current?.querySelector<HTMLElement>('.tf-board')
    board?.scrollTo({ left: to === 'end' ? board.scrollWidth : 0, behavior: 'smooth' })
  }
  return (
    <div className={fill ? 'tf-fill' : undefined} ref={box}>
      <Inline justify="space-between" wrap gap={8} className="mb-2">
        <Note margin={0}>Drag a card by its grip to move it on a stage.{wide ? ` The board scrolls sideways through to ${last}.` : ''}</Note>
        {wide ? (
          <span className="flex gap-1.5 max-[639px]:hidden">
            <Btn variant="outline" size="sm" onClick={() => slide('start')}>
              ← First stage
            </Btn>
            <Btn variant="outline" size="sm" onClick={() => slide('end')}>
              {last} →
            </Btn>
          </span>
        ) : null}
      </Inline>
      <Kanban
        fill={fill}
        label={`${label}, scrolls sideways`}
        columns={columns}
        items={items}
        idOf={idOf}
        columnOf={columnOf}
        nameOf={nameOf}
        renderCard={renderCard}
        canMove={canMove}
        onMove={(t, to) => onMove(t, to)}
        moved={(t, to) => ({ title: 'Moved on', rec: nameOf(t), text: `To ${columns.find((c) => c.key === to)?.label ?? to}.` })}
      />
    </div>
  )
}
