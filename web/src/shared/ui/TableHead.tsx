import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { cn } from '@/shared/lib/cn'
import { clampWidth } from '@/shared/lib/tableGrid'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from './primitives/dropdown-menu'

type Sort = false | 'asc' | 'desc' | 'none'

const ARIA_SORT = { asc: 'ascending', desc: 'descending', none: 'none' } as const

export function HeadCell({
  label,
  name,
  width,
  minWidth,
  sort,
  canHide,
  resize,
  menu,
  onSort,
  onHide,
  onWidth,
  onFit,
  onReset,
}: {
  label: string
  name: string
  width: number | undefined
  minWidth: number | undefined
  sort: Sort
  canHide: boolean
  resize: boolean
  menu: boolean
  onSort: (dir: 'asc' | 'desc' | 'toggle') => void
  onHide: () => void
  onWidth: (px: number | undefined) => void
  onFit: () => void
  onReset: () => void
}) {
  const cell = useRef<HTMLTableCellElement>(null)
  const drag = useRef<{ x: number; w: number }>(undefined)
  const [dragging, setDragging] = useState(false)
  const now = () => width ?? cell.current?.getBoundingClientRect().width ?? 0

  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, w: now() }
    setDragging(true)
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current) onWidth(clampWidth(drag.current.w + e.clientX - drag.current.x))
  }
  const up = () => {
    drag.current = undefined
    setDragging(false)
  }
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const by = e.key === 'ArrowRight' ? 16 : e.key === 'ArrowLeft' ? -16 : 0
    if (by) onWidth(clampWidth(now() + by))
    else if (e.key === 'Enter' || e.key === 'Delete') onWidth(undefined)
    else return
    e.preventDefault()
  }

  return (
    <th ref={cell} scope="col" aria-sort={sort ? ARIA_SORT[sort] : undefined} style={width ? { width, minWidth: width } : { minWidth }}>
      <span className="tf-table__th">
        {sort ? (
          <button type="button" className="tf-sort" onClick={() => onSort('toggle')}>
            {label}
            <span aria-hidden className={cn(sort === 'none' && 'opacity-50')}>
              {sort === 'asc' ? '↑' : sort === 'desc' ? '↓' : '↕'}
            </span>
          </button>
        ) : (
          label
        )}
        {menu && (sort || resize || canHide) ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="tf-table__hmenu" aria-label={`${name} column menu`}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <circle cx="5" cy="12" r="1.8" />
                  <circle cx="12" cy="12" r="1.8" />
                  <circle cx="19" cy="12" r="1.8" />
                </svg>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {sort ? (
                <>
                  <DropdownMenuItem onSelect={() => onSort('asc')}>Sort ascending</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onSort('desc')}>Sort descending</DropdownMenuItem>
                </>
              ) : null}
              {resize ? <DropdownMenuItem onSelect={onFit}>Fit width</DropdownMenuItem> : null}
              {canHide ? <DropdownMenuItem onSelect={onHide}>Hide column</DropdownMenuItem> : null}
              {resize ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={onReset}>Reset widths</DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </span>
      {resize ? (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={`Resize ${name}`}
          aria-valuenow={Math.round(width ?? 0) || undefined}
          tabIndex={0}
          className={cn('tf-table__grip', dragging && 'is-on')}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onDoubleClick={onFit}
          onKeyDown={key}
        />
      ) : null}
    </th>
  )
}
