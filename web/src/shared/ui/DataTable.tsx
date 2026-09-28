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
import { Chip } from './Chip'
import { Empty } from './Banner'
import { Btn } from './Button'
import { pressable } from './pressable'
import { SkeletonText } from './Skeleton'
import { TableBar, type DateFilter, type Pill, type SelectFilter } from './TableBar'
import { setShown, useTablePrefs } from './tablePrefs'

export type { SelectFilter }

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

export interface DataTableProps {
  cols: Col[]
  rows: DataRow[]
  pills?: Pill[]
  activePill?: string
  onPill?: (key: string) => void
  filters?: SelectFilter[]
  dateFilter?: DateFilter
  search?: string
  noun?: string
  total?: number
  min?: number
  emptyText: string
  emptyAction?: ReactNode
  numbered?: boolean
  wideFilters?: boolean
  loading?: boolean
  frame?: boolean
  footer?: ReactNode
  foot?: Cell[]
}

const PAGE = 25
const STICKY = 15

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

type SortValue = string | number | undefined

const sortValue = (c: Cell | undefined): SortValue => {
  if (c?.sort !== undefined) return c.sort
  if (typeof c?.v === 'number') return c.v
  const t = typeof c?.v === 'string' ? c.v.trim() : ''
  if (!t || t === '—') return undefined
  const n = Number(t.replace(/[$₹,\s]/g, '').replace('−', '-'))
  return Number.isFinite(n) ? n : t
}

const bySortValue = (a: SortValue, b: SortValue): number =>
  typeof a === 'number' && typeof b === 'number'
    ? a - b
    : typeof a === 'number'
      ? -1
      : typeof b === 'number'
        ? 1
        : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })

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
  filters,
  dateFilter,
  search,
  noun = 'orders',
  total,
  min = 860,
  emptyText,
  emptyAction,
  numbered,
  wideFilters,
  loading,
  frame = true,
  footer,
  foot,
}: DataTableProps) {
  const [innerPill, setInnerPill] = useState('all')
  const [query, setQuery] = useState('')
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

  const columns = useMemo(
    () =>
      cols.map((c, i) => ({
        id: colId(c, i),
        accessorFn: (r: DataRow) => sortValue(r.c[i]),
        enableSorting: c.sort !== false && rows.some((r) => sortValue(r.c[i]) !== undefined),
        enableHiding: i > 0 && !!c.l,
        sortFn: (a: { original: DataRow }, b: { original: DataRow }) =>
          bySortValue(sortValue(a.original.c[i]), sortValue(b.original.c[i])),
        sortUndefined: 'last' as const,
      })),
    [cols, rows],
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
  const compact = prefs.density === 'compact'
  const sticky = pageRows.length > STICKY

  const den =
    active === 'all' ? (total ?? rows.length) : (pills?.find((p) => p.key === active)?.count ?? byPill.length)

  const tm =
    (numbered ? '40px ' : '') +
    shownCols.map(({ i }) => `minmax(${cols[i]?.w ?? 100}px,${cols[i]?.f ?? 1}fr)`).join(' ')
  const hasBar = !!(pills?.length || search || filters?.length || dateFilter)
  const filtered = !!query.trim() || active !== 'all'
  const clear = () => {
    setQuery('')
    setActive('all')
  }

  const rowClass = cn('trow', compact && 'py-1.5')

  const grid = (
    <div ref={box} className={cn('tsc', sticky && 'max-h-[70vh] overflow-y-auto max-[561px]:max-h-none')}>
      <div role="table" aria-label={noun} aria-busy={loading || undefined} style={{ minWidth: min }}>
        <div role="row" className={cn('trow h', sticky && 'sticky top-0 z-10')} style={{ gridTemplateColumns: tm }}>
          {numbered ? <span role="columnheader">#</span> : null}
          {shownCols.map(({ c, i }) => {
            const label = cols[i]?.l ?? ''
            const dir = c.getIsSorted()
            return c.getCanSort() ? (
              <span key={c.id} role="columnheader" aria-sort={dir ? ARIA_SORT[dir] : 'none'}>
                <button
                  type="button"
                  className="-my-0.75 inline-flex min-h-6 items-center gap-1 tracking-[inherit] uppercase"
                  onClick={() => c.toggleSorting(undefined, false)}
                >
                  {label}
                  <span aria-hidden className={cn(!dir && 'opacity-50')}>
                    {dir === 'asc' ? '↑' : dir === 'desc' ? '↓' : '↕'}
                  </span>
                </button>
              </span>
            ) : (
              <span key={c.id} role="columnheader">{label}</span>
            )
          })}
        </div>
        <div className="tb" role="rowgroup">
          {loading ? (
            Array.from({ length: 6 }, (_, r) => (
              <div key={r} role="row" className={rowClass} style={{ gridTemplateColumns: tm }}>
                {numbered ? <div role="cell" className="cell" /> : null}
                {shownCols.map(({ c }, n) => (
                  <div key={c.id} role="cell" className="cell">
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
                    <div role="cell" className="cell" data-label="#">
                      <div className="gr mono" style={{ fontSize: 'var(--t-label)' }}>
                        {pageIndex * PAGE + ri + 1}
                      </div>
                    </div>
                  ) : null}
                  {shownCols.map(({ c, i }) => (
                    <div role="cell" className="cell" key={c.id} data-label={cols[i]?.l || undefined}>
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
                      <Btn small variant="ghost" onClick={clear}>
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
          {foot && pageRows.length > 0 && !loading ? (
            <div role="row" className={cn(rowClass, 'bg-tint')} style={{ gridTemplateColumns: tm }}>
              {numbered ? <div role="cell" className="cell" /> : null}
              {shownCols.map(({ c, i }) => {
                const x = foot[i]
                const has = x?.v != null || x?.raw != null
                return (
                  <div role="cell" className="cell" key={c.id} data-label={has ? cols[i]?.l || undefined : undefined}>
                    {x && has ? cellBody(x) : null}
                  </div>
                )
              })}
            </div>
          ) : null}
          {footer ? (
            <div role="row" className="trow" style={{ gridTemplateColumns: '1fr' }}>
              <div role="cell" className="cell">
                {footer}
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
        <TableBar
          pills={pills}
          active={active}
          onPill={setActive}
          filters={filters}
          dateFilter={dateFilter}
          search={search}
          query={query}
          onQuery={setQuery}
          wideFilters={wideFilters}
          shown={matched}
          of={den}
          noun={noun}
          columns={table
            .getAllLeafColumns()
            .filter((c) => c.getCanHide())
            .map((c) => ({ id: c.id, label: c.id, shown: c.getIsVisible(), toggle: (on) => c.toggleVisibility(on) }))}
        />
      ) : null}

      {frame ? <div className="tbl">{grid}</div> : grid}

      <Pager index={pageIndex} count={table.getPageCount()} total={matched} noun={noun} onPage={(i) => table.setPageIndex(i)} />
    </>
  )
}

function Pager({
  index,
  count,
  total,
  noun,
  onPage,
}: {
  index: number
  count: number
  total: number
  noun: string
  onPage: (i: number) => void
}) {
  if (count < 2) return null
  const from = index * PAGE + 1
  const to = Math.min(total, from + PAGE - 1)
  const step = (target: number, label: string) => {
    const off = target < 0 || target >= count
    return (
      <Btn
        small
        variant="ghost"
        aria-disabled={off}
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:hover:translate-none"
        onClick={() => {
          if (!off) onPage(target)
        }}
      >
        {label}
      </Btn>
    )
  }
  return (
    <nav aria-label={`Pages of ${noun}`} className="mt-3 flex flex-wrap items-center gap-2.5 text-small">
      <p aria-live="polite" className="mr-auto">
        {noun.charAt(0).toUpperCase() + noun.slice(1)}{' '}
        <b className="font-mono font-semibold">
          {from}–{to}
        </b>{' '}
        of <b className="font-mono font-semibold">{total}</b> · page {index + 1} of {count}
      </p>
      <div className="flex gap-2.5">
        {step(index - 1, '← Previous')}
        {step(index + 1, 'Next →')}
      </div>
    </nav>
  )
}
