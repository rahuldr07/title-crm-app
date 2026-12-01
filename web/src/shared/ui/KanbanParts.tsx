import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useDroppable } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useMoreRight } from '@/shared/hooks/useMoreRight'
import { cn } from '@/shared/lib/cn'
import { laneAt, type BoardLane } from '@/shared/lib/kanban'
import { Seg } from './Seg'
import { Why } from './Why'
import { PauseMark } from './IntentIcon'

export interface KanbanColumn {
  key: string
  label: string
  total?: ReactNode
  empty?: string
  more?: ReactNode
  count?: number
}

export function Strip({
  label,
  lane,
  columns,
  counts,
  phone,
  fill,
  children,
}: {
  label: string
  lane: BoardLane | null
  columns: readonly KanbanColumn[]
  counts: Record<string, number>
  phone: boolean
  fill: boolean
  children: ReactNode
}) {
  const board = useRef<HTMLDivElement>(null)
  const more = useMoreRight(board, columns.map((c) => c.key).join('\n'))
  const [at, setAt] = useState(0)
  const step = () => {
    const [a, b] = [...(board.current?.children ?? [])] as HTMLElement[]
    return a && b ? b.offsetLeft - a.offsetLeft : 0
  }
  const show = (key: string) => {
    const i = Math.max(0, columns.findIndex((c) => c.key === key))
    board.current?.scrollTo({ left: i * step(), behavior: 'smooth' })
    setAt(i)
  }
  const name = lane ? `${label}: ${lane.label}` : label
  const strip = (
    <>
      {phone && columns.length > 1 ? (
        <div className="mb-3">
          <Seg label={`${name}: show a column`} options={columns.map((c) => [c.key, c.label, counts[c.key] ?? 0] as const)} value={columns[at]?.key ?? ''} onChange={show} />
        </div>
      ) : null}
      <div
        ref={board}
        data-edge={more ? '' : undefined}
        className={cn('tf-board', fill && 'tf-board--fill')}
        role="region"
        aria-label={name}
        tabIndex={0}
        onScroll={phone ? (e) => setAt(laneAt(e.currentTarget.scrollLeft, step(), columns.length)) : undefined}
      >
        {children}
      </div>
    </>
  )
  return lane ? (
    <section className="tf-lane" data-tone={lane.tone}>
      <h2 className="tf-lane__head">
        {lane.tone === 'waiting' ? (
          <PauseMark />
        ) : null}
        {lane.label}
        <span>{columns.reduce((n, c) => n + (counts[c.key] ?? 0), 0)}</span>
      </h2>
      {strip}
    </section>
  ) : (
    strip
  )
}

export function Lane({
  column,
  ids,
  refused,
  under,
  children,
}: {
  column: KanbanColumn
  under?: boolean
  ids: string[]
  refused: string | null
  children: ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.key })
  const Head = under ? 'h3' : 'h2'
  return (
    <section ref={setNodeRef} className="tf-board__col" data-over={isOver ? '' : undefined} data-refused={refused ? '' : undefined} aria-label={`${column.label}, ${column.count ?? ids.length}`}>
      <Head className="tf-board__head text-13">
        <span className="tf-board__name truncate">{column.label}</span>
        <span className="flex items-baseline gap-2 tabular-nums">
          {column.total !== undefined ? <span className="font-medium text-ink2">{column.total}</span> : null}
          <span>{column.count ?? ids.length}</span>
        </span>
      </Head>
      {refused ? <Why id={`lane-${column.key}-why`}>{refused}</Why> : null}
      <SortableContext id={column.key} items={ids} strategy={verticalListSortingStrategy}>
        <div className="tf-board__cards">
          {children}
          {ids.length ? null : <p className="tf-board__empty">{column.empty ?? 'Nothing here. Drag a card in.'}</p>}
        </div>
      </SortableContext>
      {column.more ?? null}
    </section>
  )
}

export function Card({ id, name, refused, ask, onAskClose, children }: { id: string; name: string; refused: string | null; ask?: ReactNode; onAskClose?: () => void; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  const { onKeyDown, ...pointer } = listeners ?? {}
  const why = `card-${id}-why`
  const box = useRef<HTMLDivElement>(null)
  const open = !!ask
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => box.current?.querySelector<HTMLElement>('textarea, input, select, button')?.focus(), 60)
    return () => clearTimeout(t)
  }, [open])
  return (
    <article
      ref={setNodeRef}
      className={cn('tf-board__card', isDragging && 'is-dragging')}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...pointer}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        className="tf-board__grip"
        data-card={id}
        {...attributes}
        onKeyDown={onKeyDown as ((e: KeyboardEvent<HTMLButtonElement>) => void) | undefined}
        aria-roledescription="movable card"
        aria-label={`Move ${name}`}
        aria-describedby={[attributes['aria-describedby'], refused ? why : ''].filter(Boolean).join(' ')}
      >
        <svg viewBox="0 0 10 16" width="10" height="16" fill="currentColor" aria-hidden="true">
          <circle cx="2.5" cy="3" r="1.3" />
          <circle cx="7.5" cy="3" r="1.3" />
          <circle cx="2.5" cy="8" r="1.3" />
          <circle cx="7.5" cy="8" r="1.3" />
          <circle cx="2.5" cy="13" r="1.3" />
          <circle cx="7.5" cy="13" r="1.3" />
        </svg>
      </button>
      {children}
      {ask ? (
        <div
          ref={box}
          className="tf-board__ask"
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Escape') onAskClose?.()
          }}
        >
          {ask}
        </div>
      ) : null}
      {refused ? <Why id={why}>{refused}</Why> : null}
    </article>
  )
}
