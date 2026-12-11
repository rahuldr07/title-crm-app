import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { cn } from '@/shared/lib/cn'
import { MAX_WIDTH, MIN_WIDTH, clampWidth, fitWidth, frozenWidths } from '@/shared/lib/tableGrid'
import { setWidth } from './tablePrefs'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from './primitives/dropdown-menu'

type Sort = false | 'asc' | 'desc' | 'none'

const ARIA_SORT = { asc: 'ascending', desc: 'descending', none: 'none' } as const

const ARROW = { asc: 'M8 13V3M4 7l4-4 4 4', desc: 'M8 3v10M4 9l4 4 4-4', none: 'M5 6l3-3 3 3M5 10l3 3 3-3' } as const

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
  className,
}: {
  className?: string | undefined
  label: ReactNode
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
  const [seen, setSeen] = useState(0)
  useLayoutEffect(() => {
    const w = Math.round(cell.current?.getBoundingClientRect().width ?? 0)
    if (w !== seen) setSeen(w)
  }, [seen, width])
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
    <th ref={cell} scope="col" className={className} aria-sort={sort ? ARIA_SORT[sort] : undefined} style={width ? { width, minWidth: width } : { minWidth }}>
      <span className="tf-table__th">
        {sort ? (
          <button type="button" className="tf-sort group/sort" onClick={() => onSort('toggle')}>
            {label}
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={cn(sort === 'none' && 'opacity-0 group-hover/sort:opacity-100 group-focus-visible/sort:opacity-100 pointer-coarse:opacity-100')}>
              <path d={ARROW[sort]} />
            </svg>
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
          aria-valuenow={Math.round(width ?? seen)}
          aria-valuemin={MIN_WIDTH}
          aria-valuemax={MAX_WIDTH}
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

export function useColumnWidths({
  box,
  lead,
  saved,
  shown,
  table,
}: {
  box: RefObject<HTMLDivElement | null>
  lead: number
  saved: Record<string, number>
  shown: { id: string; w: number | undefined }[]
  table: string
}) {
  const fixed = Object.keys(saved).length > 0
  const widen = (id: string, px: number | undefined) => {
    if (px !== undefined && !fixed) {
      const measured = [...(box.current?.querySelectorAll<HTMLElement>('thead th') ?? [])].slice(lead).map((th) => th.getBoundingClientRect().width)
      Object.entries(frozenWidths(shown.map((c) => c.id), measured, id)).forEach(([other, w]) => setWidth(table, other, w))
    }
    setWidth(table, id, px)
  }
  const fit = (n: number) =>
    fitWidth(
      [...(box.current?.querySelectorAll<HTMLElement>(`tr > :nth-child(${n + 1 + lead}) > *`) ?? [])].map((el) => {
        const was = el.style.width
        el.style.width = 'max-content'
        const w = el.getBoundingClientRect().width
        el.style.width = was
        return w
      }),
    )
  const tableWidth = fixed ? shown.reduce((sum, c) => sum + (saved[c.id] ?? c.w ?? 160), lead * 44) : 0
  return { widths: saved, widen, fit, fixed, tableWidth }
}
