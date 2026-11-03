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
import { toneText } from './style'
import { bySortValue, sortValue } from '@/shared/lib/tableSort'
import { Chip, cellChips } from './Chip'
import { Empty } from './Banner'
import { Btn, Pill } from './Button'
import { Pager } from './Pager'
import { pressable } from './pressable'
import { SkeletonText } from './Skeleton'
import { FilterBar, ViewMenu } from './FilterBar'
import { filterSummary } from '@/shared/lib/filterSummary'
import { resetWidths, setShown, useTablePrefs, type Density } from './tablePrefs'
import { cellText, featuresOf, leadClass, type TableFeatures } from '@/shared/lib/tableGrid'
import { useRowPick } from './useRowPick'
import { BulkBar, TickAll, TickRow } from './BulkBar'
import { HeadCell, useColumnWidths } from './TableHead'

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
  paged?: boolean
  features?: Partial<TableFeatures>
}

const stock = tableFeatures({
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

const cellBody = (x: Cell) => (
  <>
    {x.raw ? x.raw : x.chip ? <Chip kind={x.chip}>{x.v}</Chip> : <div className={cn(x.mono && 'font-mono tabular-nums', x.small && 'text-13', x.tone && toneText[x.tone]) || undefined}>{x.v}</div>}
    {x.s ? <div className={cn('tf-cell-sub', x.bad && 'text-destructive-strong')}>{x.s}</div> : null}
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
  paged = true,
  features,
}: DataTableProps) {
  const [innerPill, setInnerPill] = useState('all')
  const [innerQuery, setInnerQuery] = useState('')
  const query = given ?? innerQuery
  const setQuery = onQuery ?? setInnerQuery
  const [sorting, setSorting] = useState<SortingState>([])
  const box = useRef<HTMLDivElement>(null)
  const prefs = useTablePrefs()
  const on = featuresOf(features, paged)
  const size = paged ? (prefs.size ?? 25) : Math.max(rows.length, 1)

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

  const pageKey = `${size}\n${query}\n${JSON.stringify(sorting)}\n${byPill.map((r) => r.id).join(' ')}`
  const [page, setPage] = useState({ key: pageKey, index: 0 })
  if (page.key !== pageKey) setPage({ key: pageKey, index: 0 })
  const pageIndex = page.key === pageKey ? page.index : 0
  const pagination = { pageIndex, pageSize: size }

  const table = useTable({
    features: stock,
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
  const lead = (numbered ? 1 : 0) + (on.select ? 1 : 0)
  const { widths, widen, fit, fixed, tableWidth } = useColumnWidths({
    box,
    lead,
    saved: (on.resize && prefs.widths[prefsKey]) || {},
    shown: shownCols.map(({ c, i }) => ({ id: c.id, w: cols[i]?.w })),
    table: prefsKey,
  })

  const pageRows = table.getRowModel().rows
  const matched = table.getFilteredRowModel().rows.length
  const compact = (prefs.density ?? density) === 'compact'
  const { live, all, at, tick, setPicked, copy, keys, spoken, inOrder } = useRowPick({
    on,
    inOrder: table.getPrePaginatedRowModel().rows.map((r) => r.original),
    pageRows: pageRows.map((r) => r.original),
    box,
    noun,
    head: shownCols.map(({ i }) => cols[i]?.l ?? ''),
    pickCells: (r) => shownCols.map(({ i }) => cellText(r.c[i])),
  })

  const den =
    active === 'all' ? (total ?? rows.length) : (pills?.find((p) => p.key === active)?.count ?? byPill.length)

  const hasBar = !!(pills?.length || search || pipeline || facets)
  const filtered = !!query.trim() || active !== 'all' || !!onClear
  const clear = () => {
    setQuery('')
    setActive('all')
    onClear?.()
  }
  const label = pills?.find((p) => p.key === active)?.label
  const said = [...(label && active !== 'all' ? [label.toLowerCase()] : []), ...parts, ...(query.trim() ? [`matching “${query.trim()}”`] : [])]

  const span = shownCols.length + lead
  const grid = (
    <div ref={box} role="region" aria-label={on.keys ? `${noun}. Arrow keys move${on.select ? ', Space selects' : ''}, Enter opens.` : `${noun}, scrolls sideways`} tabIndex={0} onKeyDown={keys} className={cn('tf-table-wrap max-h-[70vh] overflow-auto', !frame && 'tf-table-wrap--bare')}>
      <table
        className={cn('tf-table tf-table--sticky tf-table--pin', leadClass(numbered, on.select), compact && 'tf-table--compact', fixed && 'tf-table--fixed')}
        aria-label={noun}
        aria-busy={loading || undefined}
        aria-multiselectable={on.select || undefined}
        style={fixed ? { tableLayout: 'fixed', width: tableWidth, minWidth: '100%' } : { minWidth: min }}
      >
        <thead>
          <tr>
            {on.select ? (
              <TickAll label={`Select all ${matched} ${noun}`} all={all} some={live.size > 0} onChange={() => setPicked(all ? new Set() : new Set(inOrder.map((r) => r.id)))} />
            ) : null}
            {numbered ? <th scope="col" className="tf-cell-num">#</th> : null}
            {shownCols.map(({ c, i }, n) => {
              const label = cols[i]?.l ?? ''
              const dir = c.getIsSorted()
              return (
                <HeadCell
                  key={c.id}
                  label={label}
                  name={label || `Column ${n + 1}`}
                  width={widths[c.id]}
                  minWidth={cols[i]?.w}
                  sort={c.getCanSort() ? dir || 'none' : false}
                  canHide={c.getCanHide()}
                  resize={on.resize}
                  menu={on.menu}
                  onSort={(to) => (to === 'toggle' ? c.toggleSorting(undefined, false) : c.toggleSorting(to === 'desc', false))}
                  onHide={() => c.toggleVisibility(false)}
                  onWidth={(px) => widen(c.id, px)}
                  onFit={() => widen(c.id, fit(n))}
                  onReset={() => resetWidths(prefsKey)}
                />
              )
            })}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            Array.from({ length: 6 }, (_, r) => (
              <tr key={r} className="tf-skeleton-row">
                {on.select ? <td /> : null}
                {numbered ? <td /> : null}
                {shownCols.map(({ c }, n) => (
                  <td key={c.id}>
                    <SkeletonText className={n === 0 ? 'w-3/5' : 'w-2/5'} />
                  </td>
                ))}
              </tr>
            ))
          ) : pageRows.length ? (
            pageRows.map((row, ri) => {
              const r = row.original
              return (
                <tr
                  key={r.id}
                  className={cn(r.onClick && 'is-click', ri === at && 'is-focus', r.className)}
                  {...(r.onClick ? { ...pressable(r.onClick), 'aria-label': r.label } : {})}
                  role="row"
                  aria-selected={on.select ? live.has(r.id) : undefined}
                >
                  {on.select ? <TickRow label={`Select ${r.label ?? r.id}`} on={live.has(r.id)} onTick={(range) => tick(r.id, range)} /> : null}
                  {numbered ? (
                    <td className="tf-cell-num">
                      <span className="tf-cell-sub">{pageIndex * size + ri + 1}</span>
                    </td>
                  ) : null}
                  {shownCols.map(({ c, i }) => (
                    <td className={cellChips} key={c.id}>
                      {cellBody(r.c[i] ?? {})}
                    </td>
                  ))}
                </tr>
              )
            })
          ) : (
            <tr>
              <td colSpan={span} style={{ position: 'static' }}>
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
              </td>
            </tr>
          )}
        </tbody>
        {footer && pageRows.length > 0 && !loading ? (
          <tfoot>
            <tr>
              {on.select ? <td /> : null}
              {numbered ? <td /> : null}
              {shownCols.map(({ c, i }, n) => (
                <td className={cn(n > 0 && 'font-mono')} key={c.id}>
                  {footer[i]}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
        {below ? (
          <tbody>
            <tr>
              <td colSpan={span} style={{ position: 'static' }}>
                {below}
              </td>
            </tr>
          </tbody>
        ) : null}
      </table>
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

      {grid}

      <Pager index={pageIndex} size={size} count={table.getPageCount()} total={matched} noun={noun} selected={live.size} sizes={on.sizes} spoken={spoken} onPage={(i) => table.setPageIndex(i)} />
      {live.size > 0 ? <BulkBar count={live.size} noun={noun} onCopy={copy} onClear={() => setPicked(new Set())} /> : null}
    </>
  )
}
