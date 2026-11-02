import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  columnFilteringFeature,
  columnVisibilityFeature,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  globalFilteringFeature,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type SortingState,
  type Updater,
} from '@tanstack/react-table'
import type { ChipKind } from '@/data/types'
import { cn } from '@/shared/lib/cn'
import { bySortValue, sortValue } from '@/shared/lib/tableSort'
import { Chip, cellChips } from './Chip'
import { Empty } from './Banner'
import { Btn, Pill } from './Button'
import { Pager } from './Pager'
import { pressable } from './pressable'
import { SkeletonText } from './Skeleton'
import { FilterBar, ViewMenu } from './FilterBar'
import { filterSummary } from '@/shared/lib/filterSummary'
import { setShown, useTablePrefs, type Density } from './tablePrefs'

interface Col {
  l: string
  w?: number
  f?: number
  sort?: boolean
  hide?: boolean
}

interface Cell {
  v?: ReactNode
  mono?: boolean
  s?: ReactNode
  bad?: boolean
  chip?: ChipKind
  raw?: ReactNode
  sort?: string | number | undefined
  tone?: 'ok' | 'warn' | 'bad' | 'gr' | undefined
  small?: boolean
}

export interface DataRow {
  id: string
  k?: string | string[]
  c: Cell[]
  onClick?: () => void
  label?: string | undefined
  search?: string
  className?: string | undefined
}

interface TablePill {
  key: string
  label: string
  count?: number
  urgent?: boolean
}

export interface DataTableProps {
  cols: Col[]
  rows: DataRow[]
  pills?: TablePill[]
  activePill?: string
  onPill?: (key: string) => void
  pipeline?: ReactNode
  facets?: ReactNode
  parts?: string[]
  onClear?: (() => void) | undefined
  search?: string
  query?: string
  onQuery?: (q: string) => void
  noun?: string
  total?: number
  min?: number
  emptyText: string
  emptyAction?: ReactNode
  numbered?: boolean
  loading?: boolean
  frame?: boolean
  density?: Density
  below?: ReactNode
  footer?: ReactNode[]
}

const PAGE = 25

const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
  columnVisibilityFeature,
})

const texts = new WeakMap<DataRow, string>()

const textOf = (r: DataRow): string => {
  let t = texts.get(r)
  if (t === undefined) {
    t = [...r.c.flatMap((c) => [c.v, c.s]), r.search]
      .filter((x) => typeof x === 'string' || typeof x === 'number')
      .join(' ')
      .toLowerCase()
    texts.set(r, t)
  }
  return t
}

const resolve = <T,>(u: Updater<T>, prev: T): T => (typeof u === 'function' ? (u as (p: T) => T)(prev) : u)

const colId = (c: Col, i: number) => c.l || `#${i}`

const ARIA_SORT = { asc: 'ascending', desc: 'descending' } as const

const cellBody = (x: Cell) => (
  <>
    {x.raw ? x.raw : x.chip ? <Chip kind={x.chip}>{x.v}</Chip> : <div className={cn('v', x.mono && 'mono', x.small && 'text-small', x.tone)}>{x.v}</div>}
    {x.s ? <div className={`s${x.bad ? ' bad' : ''}`}>{x.s}</div> : null}
  </>
)

export function DataTable({
  cols,
  rows,
  pills,
  activePill,
  onPill,
  pipeline,
  facets,
  parts = [],
  onClear,
  search,
  query: given,
  onQuery,
  noun = 'orders',
  total,
  min = 860,
  emptyText,
  emptyAction,
  numbered,
  loading,
  frame = true,
  density = 'comfortable',
  below,
  footer,
}: DataTableProps) {
  const [innerPill, setInnerPill] = useState('all')
  const [innerQuery, setInnerQuery] = useState('')
  const query = given ?? innerQuery
  const setQuery = onQuery ?? setInnerQuery
  const [sorting, setSorting] = useState<SortingState>([])
  const box = useRef<HTMLDivElement>(null)
  const prefs = useTablePrefs()

  const active = activePill ?? innerPill
  const setActive = onPill ?? setInnerPill

  const byPill = useMemo(
    () =>
      active === 'all'
        ? rows
        : rows.filter((r) => (Array.isArray(r.k) ? r.k.includes(active) : r.k === active)),
    [rows, active],
  )

  const ids = cols.map(colId).join('\n')
  const sorts = cols.map((c, i) => (c.sort !== false && rows.some((r) => sortValue(r.c[i]) !== undefined) ? 1 : 0)).join('')
  const columns = useMemo(
    () =>
      ids.split('\n').map((id, i) => ({
        id,
        accessorFn: (r: DataRow) => sortValue(r.c[i]),
        enableSorting: sorts[i] === '1',
        enableHiding: i > 0 && id !== `#${i}`,
        sortFn: (a: { original: DataRow }, b: { original: DataRow }) =>
          bySortValue(sortValue(a.original.c[i]), sortValue(b.original.c[i])),
        sortUndefined: 'last' as const,
      })),
    [ids, sorts],
  )

  const prefsKey = `${noun}:${cols.map((c) => c.l).join('|')}`
  const columnVisibility = useMemo(
    () => ({
      ...Object.fromEntries(cols.flatMap((c, i) => (c.hide ? [[colId(c, i), false]] : []))),
      ...prefs.columns[prefsKey],
    }),
    [cols, prefs.columns, prefsKey],
  )

  const pageKey = `${query}\n${JSON.stringify(sorting)}\n${byPill.map((r) => r.id).join(' ')}`
  const [page, setPage] = useState({ key: pageKey, index: 0 })
  if (page.key !== pageKey) setPage({ key: pageKey, index: 0 })
  const pageIndex = page.key === pageKey ? page.index : 0
  const pagination = { pageIndex, pageSize: PAGE }

  const table = useTable({
    features,
    columns,
    data: byPill,
    getRowId: (r) => r.id,
    state: { sorting, globalFilter: query, pagination, columnVisibility },
    onSortingChange: (u) => setSorting(resolve(u, sorting)),
    onPaginationChange: (u) => setPage({ key: pageKey, index: resolve(u, pagination).pageIndex }),
    onColumnVisibilityChange: (u) => setShown(prefsKey, resolve(u, columnVisibility)),
    globalFilterFn: (row, _id, q: string) => textOf(row.original).includes(q.trim().toLowerCase()),
    autoResetPageIndex: false,
    enableMultiSort: false,
  })

  useEffect(() => {
    box.current?.scrollTo?.({ top: 0 })
  }, [pageIndex])

  const shownCols = table.getVisibleLeafColumns().map((c) => ({ c, i: columns.findIndex((x) => x.id === c.id) }))
  const pageRows = table.getRowModel().rows
  const matched = table.getFilteredRowModel().rows.length
  const compact = (prefs.density ?? density) === 'compact'

  const den =
    active === 'all' ? (total ?? rows.length) : (pills?.find((p) => p.key === active)?.count ?? byPill.length)

  const tm =
    (numbered ? '40px ' : '') +
    shownCols.map(({ i }) => `minmax(${cols[i]?.w ?? 100}px,${cols[i]?.f ?? 1}fr)`).join(' ')
  const hasBar = !!(pills?.length || search || pipeline || facets)
  const filtered = !!query.trim() || active !== 'all' || !!onClear
  const clear = () => {
    setQuery('')
    setActive('all')
    onClear?.()
  }
  const label = pills?.find((p) => p.key === active)?.label
  const said = [...(label && active !== 'all' ? [label.toLowerCase()] : []), ...parts, ...(query.trim() ? [`matching “${query.trim()}”`] : [])]

  const rowClass = cn('trow max-[639px]:pl-0 max-[560px]:pl-3.5', compact && 'py-1.5')
  const stick = 'max-[639px]:sticky max-[639px]:z-1 max-[639px]:flex max-[639px]:flex-col max-[639px]:justify-center max-[639px]:self-stretch max-[560px]:static max-[560px]:block max-[560px]:self-auto'
  const numPin = cn(stick, 'max-[639px]:left-0 max-[639px]:pl-4.5 max-[560px]:p-0')
  const firstPin = (n: number) =>
    n === 0 ? (numbered ? cn(stick, 'max-[639px]:left-10 max-[639px]:-ml-3 max-[639px]:pl-3 max-[560px]:m-0 max-[560px]:p-0') : cn(stick, 'max-[639px]:left-0 max-[639px]:pl-4.5 max-[560px]:p-0')) : ''

  const grid = (
    <div ref={box} className="tsc max-h-[70vh] overflow-y-auto max-[561px]:max-h-none">
      <div role="table" aria-label={noun} aria-busy={loading || undefined} style={{ minWidth: min }}>
        <div role="row" className="trow h max-[639px]:pl-0 sticky top-0 z-10 max-[561px]:static" style={{ gridTemplateColumns: tm }}>
          {numbered ? <span role="columnheader" className={cn(numPin, 'bg-tint')}>#</span> : null}
          {shownCols.map(({ c, i }, n) => {
            const label = cols[i]?.l ?? ''
            const dir = c.getIsSorted()
            const at = cn(firstPin(n), n === 0 && 'bg-tint')
            return c.getCanSort() ? (
              <span key={c.id} role="columnheader" className={at} aria-sort={dir ? ARIA_SORT[dir] : 'none'}>
                <button
                  type="button"
                  className="-my-1 inline-flex min-h-6 items-center gap-1 tracking-[inherit] uppercase"
                  onClick={() => c.toggleSorting(undefined, false)}
                >
                  {label}
                  <span aria-hidden className={cn(!dir && 'opacity-50')}>
                    {dir === 'asc' ? '↑' : dir === 'desc' ? '↓' : '↕'}
                  </span>
                </button>
              </span>
            ) : (
              <span key={c.id} role="columnheader" className={at}>{label}</span>
            )
          })}
        </div>
        <div className="tb" role="rowgroup">
          {loading ? (
            Array.from({ length: 6 }, (_, r) => (
              <div key={r} role="row" className={rowClass} style={{ gridTemplateColumns: tm }}>
                {numbered ? <div role="cell" className={cellChips} /> : null}
                {shownCols.map(({ c }, n) => (
                  <div key={c.id} role="cell" className={cellChips}>
                    <SkeletonText className={n === 0 ? 'w-3/5' : 'w-2/5'} />
                  </div>
                ))}
              </div>
            ))
          ) : pageRows.length ? (
            pageRows.map((row, ri) => {
              const r = row.original
              return (
                <div
                  key={r.id}
                  className={cn(rowClass, r.className)}
                  style={{ gridTemplateColumns: tm }}
                  {...(r.onClick ? { ...pressable(r.onClick), 'aria-label': r.label } : {})}
                  role="row"
                >
                  {numbered ? (
                    <div role="cell" className={cn(cellChips, numPin, 'bg-card')} data-label="#">
                      <div className="gr mono" style={{ fontSize: 'var(--t-label)' }}>
                        {pageIndex * PAGE + ri + 1}
                      </div>
                    </div>
                  ) : null}
                  {shownCols.map(({ c, i }, n) => (
                    <div role="cell" className={cn(cellChips, firstPin(n), n === 0 && 'bg-card')} key={c.id} data-label={cols[i]?.l || undefined}>
                      {cellBody(r.c[i] ?? {})}
                    </div>
                  ))}
                </div>
              )
            })
          ) : (
            <div role="row">
              <div role="cell">
                <Empty
                  action={
                    emptyAction ??
                    (filtered ? (
                      <Btn size="sm" variant="outline" onClick={clear}>
                        Clear filters
                      </Btn>
                    ) : undefined)
                  }
                >
                  {emptyText}
                </Empty>
              </div>
            </div>
          )}
          {footer && pageRows.length > 0 && !loading ? (
            <div role="row" className={cn(rowClass, 'bg-tint font-bold')} style={{ gridTemplateColumns: tm }}>
              {numbered ? <div role="cell" className={cn(cellChips, numPin, 'bg-tint')} /> : null}
              {shownCols.map(({ c, i }, n) => (
                <div role="cell" className={cn(cellChips, n > 0 && 'font-mono', firstPin(n), n === 0 && 'bg-tint')} key={c.id} data-label={footer[i] ? cols[i]?.l || undefined : undefined}>
                  {footer[i]}
                </div>
              ))}
            </div>
          ) : null}
          {below ? (
            <div role="row" className="trow" style={{ gridTemplateColumns: '1fr' }}>
              <div role="cell" className={cellChips}>
                {below}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )

  return (
    <>
      {hasBar ? (
        <FilterBar
          pipeline={pipeline}
          search={search ? { label: search, value: query, onChange: setQuery } : undefined}
          facets={
            <>
              {(pills ?? []).map((p) => (
                <Pill key={p.key} urgent={!!p.urgent} on={p.key === active} count={p.count ?? null} onClick={() => setActive(p.key)}>
                  {p.label}
                </Pill>
              ))}
              {facets}
            </>
          }
          summary={filterSummary(matched, den, noun, said)}
          onClear={filtered ? clear : undefined}
          view={
            <ViewMenu
              density={density}
              columns={table
                .getAllLeafColumns()
                .filter((c) => c.getCanHide())
                .map((c) => ({ id: c.id, label: c.id, shown: c.getIsVisible(), toggle: (on) => c.toggleVisibility(on) }))}
            />
          }
        />
      ) : null}

      {frame ? <div className="tbl">{grid}</div> : grid}

      <Pager index={pageIndex} size={PAGE} count={table.getPageCount()} total={matched} noun={noun} onPage={(i) => table.setPageIndex(i)} />
    </>
  )
}
