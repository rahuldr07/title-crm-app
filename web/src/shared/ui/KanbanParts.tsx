import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'
import { useDroppable } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from '@/shared/lib/cn'
import { Why } from './Why'

export interface KanbanColumn {
  key: string
  label: string
  total?: ReactNode
  empty?: string
  colour?: string | undefined
}

export function Lane({
  column,
  ids,
  refused,
  children,
}: {
  column: KanbanColumn
  ids: string[]
  refused: string | null
  children: ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.key })
  return (
    <section ref={setNodeRef} className="tf-board__col" data-over={isOver ? '' : undefined} data-refused={refused ? '' : undefined} aria-label={`${column.label}, ${ids.length}`}>
      <h2 className="tf-board__head text-13" data-cap={column.colour ? '' : undefined} style={column.colour ? ({ '--col-cap': column.colour } as CSSProperties) : undefined}>
        <span className="truncate">{column.label}</span>
        <span className="flex items-baseline gap-2 font-mono tabular-nums">
          {column.total !== undefined ? <span className="text-xs font-medium">{column.total}</span> : null}
          <span>{ids.length}</span>
        </span>
      </h2>
      {refused ? <Why id={`lane-${column.key}-why`}>{refused}</Why> : null}
      <SortableContext id={column.key} items={ids} strategy={verticalListSortingStrategy}>
        <div className="tf-board__cards">
          {children}
          {ids.length ? null : <p className="tf-board__empty">{column.empty ?? 'Nothing here. Drag a card in.'}</p>}
        </div>
      </SortableContext>
    </section>
  )
}

export function Card({ id, name, refused, children }: { id: string; name: string; refused: string | null; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  const { onKeyDown, ...pointer } = listeners ?? {}
  const why = `card-${id}-why`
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
      {refused ? <Why id={why}>{refused}</Why> : null}
    </article>
  )
}
