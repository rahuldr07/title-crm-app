import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTable, type SortingState } from '@tanstack/react-table'
import { cn } from '@/shared/lib/cn'
import { bySortValue, sortValue } from '@/shared/lib/tableSort'
import { cellChips } from './Chip'
import { Pager } from './Pager'
import { QuickViews } from './QuickViews'
import { pressable } from './pressable'
import { EmptyRow, SkeletonRows, cellBody, type Cell } from './TableCells'
import { FilterBar, ViewMenu } from './FilterBar'
import { filterSummary } from '@/shared/lib/filterSummary'
import { groupsOf } from '@/shared/lib/groups'
import { resetWidths, setShown, useTablePrefs } from './tablePrefs'
import { cellText, clampPage, contentAfter, featuresOf, leadClass } from '@/shared/lib/tableGrid'
import { useRowPick } from './useRowPick'
import { BulkBar, TickAll, TickRow } from './BulkBar'
import { HeadCell, useColumnWidths } from './TableHead'
import { HIDE_BELOW, MoreRight, TableCards } from './TableCards'
import { useMoreRight } from '@/shared/hooks/useMoreRight'
import { useStickToPage } from '@/shared/hooks/useStickToPage'
import { useHeadLifted } from '@/shared/hooks/useHeadLifted'
import { colId, resolve, stock, textOf, type DataTableProps } from './tableModel'
import { RowActions } from './RowActions'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'

export interface DataRow {
  id: string
  k?: string | string[]
  c: Cell[]
  onClick?: () => void
  label?: string | undefined
  search?: string
  className?: string | undefined
  tone?: 'waiting' | 'late' | undefined
}

const TONE = { late: 'is-late', waiting: 'is-flagged' } as const

export function DataTable({
  cols,
  rows,
  pills,
  activePill,
  homePill = 'all',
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
  loading,
  frame = true,
  density = 'comfortable',
  below,
  footer,
  paged = true,
  features,
  fill,
  mobile,
  more,
  page: givenPage,
  onPage,
  groupBy,
}: DataTableProps) {
  const phone = useMediaQuery('(max-width: 639px)')
  const cards = mobile === 'cards' && phone
  const holder = useRef<HTMLDivElement>(null)
  const [followed, setFollowed] = useState(false)
  useLayoutEffect(() => {
    const el = holder.current
    const next = !!el && contentAfter<Element>(el, (n) => n.matches('.tf-content, main'), shows)
    if (next !== followed) setFollowed(next)
  }, [followed, rows, loading, phone])
  const filling = !!fill && !phone && !followed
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
  const q = query.trim().toLowerCase()
  const count = q ? byPill.filter((r) => textOf(r).includes(q)).length : byPill.length
  const pageIndex = clampPage(givenPage ?? (page.key === pageKey ? page.index : 0), count, size)
  const keyed = useRef(pageKey)
  useEffect(() => {
    if (keyed.current === pageKey) return
    keyed.current = pageKey
    if (givenPage) onPage?.(0)
  }, [pageKey, givenPage, onPage])
  useEffect(() => {
    if (count && !loading && givenPage !== undefined && givenPage !== pageIndex && keyed.current === pageKey) onPage?.(pageIndex)
  }, [count, loading, givenPage, pageIndex, pageKey, onPage])
  const pagination = { pageIndex, pageSize: size }

  const table = useTable({
    features: stock,
    columns,
    data: byPill,
    getRowId: (r) => r.id,
    state: { sorting, globalFilter: query, pagination, columnVisibility },
    onSortingChange: (u) => setSorting(resolve(u, sorting)),
    onPaginationChange: (u) => (onPage ?? ((index) => setPage({ key: pageKey, index })))(resolve(u, pagination).pageIndex),
    onColumnVisibilityChange: (u) => setShown(prefsKey, resolve(u, columnVisibility)),
    globalFilterFn: (row, _id, q: string) => textOf(row.original).includes(q.trim().toLowerCase()),
    autoResetPageIndex: false,
    enableMultiSort: false,
  })

  const turned = useRef(`${pageIndex}:${size}`)
  useEffect(() => {
    const el = box.current
    if (!el || turned.current === `${pageIndex}:${size}`) return
    turned.current = `${pageIndex}:${size}`
    el.scrollTo?.({ top: 0 })
    const top = el.getBoundingClientRect().top
    if (top < parseFloat(getComputedStyle(el).scrollMarginTop || '0') || top > window.innerHeight) el.scrollIntoView?.({ block: 'start' })
  }, [pageIndex, size])

  const shownCols = table.getVisibleLeafColumns().map((c) => ({ c, i: columns.findIndex((x) => x.id === c.id) }))
  const lead = on.select ? 1 : 0
  const { widths, widen, fit, fixed, tableWidth } = useColumnWidths({
    box,
    lead,
    saved: (on.resize && prefs.widths[prefsKey]) || {},
    shown: shownCols.map(({ c, i }) => ({ id: c.id, w: cols[i]?.w })),
    table: prefsKey,
  })

  const groups = groupBy ? groupsOf(table.getRowModel().rows, (r) => groupBy(r.original)) : null
  const pageRows = groups ? groups.flatMap((g) => g.items) : table.getRowModel().rows
  const heads = new Map(groups?.map((g) => [g.items[0]?.id, g.key]))
  const sizes = new Map(groupBy ? groupsOf(table.getPrePaginatedRowModel().rows, (r) => groupBy(r.original)).map((g) => [g.key, g.items.length]) : [])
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
  const filtered = !!query.trim() || active !== homePill || !!onClear
  const clear = () => {
    setQuery('')
    setActive(homePill)
    onClear?.()
  }
  const label = pills?.find((p) => p.key === active)?.label
  const said = [...(label && active !== 'all' ? [label.toLowerCase()] : []), ...parts, ...(query.trim() ? [`matching “${query.trim()}”`] : [])]

  const span = shownCols.length + lead
  const colClass = (i: number) => cn(cols[i]?.hideBelow && HIDE_BELOW[cols[i].hideBelow], cols[i]?.pin && 'tf-cell-pin', cols[i]?.num && 'tf-num') || undefined
  const squeeze = phone && cols.some((c) => c.hideBelow)
  const moreRight = useMoreRight(box, `${cards}${span}${pageRows.length}`)
  const pageSticky = useStickToPage(box, filling, `${cards}${span}${pageRows.length}`)
  const lifted = useHeadLifted(box, pageSticky, `${cards}${span}${pageRows.length}`)
  const grid = cards ? (
    <TableCards cols={shownCols.map(({ i }) => cols[i] ?? { l: '' })} rows={pageRows.map((r) => ({ ...r.original, className: cn(r.original.className, r.original.tone && TONE[r.original.tone]), c: shownCols.map(({ i }) => r.original.c[i] ?? {}), ...(heads.has(r.id) ? { head: heads.get(r.id), count: sizes.get(heads.get(r.id) ?? '') } : {}) }))} noun={noun} emptyText={emptyText} empty={emptyAction} />
  ) : (
    <div className="tf-table-box" data-edge={moreRight ? '' : undefined}>
    <div ref={box} role="region" aria-label={on.keys ? `${noun}. Arrow keys move${on.select ? ', Space selects' : ''}, Enter opens.` : `${noun}, scrolls sideways`} tabIndex={0} onKeyDown={keys} data-lifted={lifted ? '' : undefined} className={cn('tf-table-wrap', filling ? 'overflow-auto' : pageSticky && 'tf-table-wrap--page', !frame && 'tf-table-wrap--bare')}>
      <table
        className={cn('tf-table tf-table--sticky tf-table--pin', leadClass(on.select), compact && 'tf-table--compact', fixed && 'tf-table--fixed')}
        aria-label={noun}
        aria-busy={loading || undefined}
        style={fixed ? { tableLayout: 'fixed', width: tableWidth, minWidth: '100%' } : { minWidth: squeeze ? '100%' : min }}
      >
        <thead>
          <tr>
            {on.select ? (
              <TickAll label={`Select all ${matched} ${noun}`} all={all} some={live.size > 0} onChange={() => setPicked(all ? new Set() : new Set(inOrder.map((r) => r.id)))} />
            ) : null}
            {shownCols.map(({ c, i }, n) => {
              const label = cols[i]?.l ?? ''
              const dir = c.getIsSorted()
              return (
                <HeadCell
                  key={c.id}
                  className={colClass(i)}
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
            <SkeletonRows lead={lead} ids={shownCols.map(({ c }) => c.id)} />
          ) : pageRows.length ? (
            pageRows.map((row, ri) => {
              const r = row.original
              const head = heads.get(r.id)
              return (
                <Fragment key={r.id}>
                  {head === undefined ? null : (
                    <tr className="tf-table__group">
                      <th colSpan={span} scope="colgroup">
                        {head} <span>{sizes.get(head)}</span>
                      </th>
                    </tr>
                  )}
                  <tr
                    data-row-id={r.id}
                    className={cn(r.onClick && 'is-click', ri === at && 'is-focus', r.className, r.tone && TONE[r.tone])}
                    {...(r.onClick ? { ...pressable(r.onClick), 'aria-label': r.label } : {})}
                    role="row"
                    aria-selected={on.select ? live.has(r.id) : undefined}
                  >
                    {on.select ? <TickRow label={`Select ${r.label ?? r.id}`} on={live.has(r.id)} onTick={(range) => tick(r.id, range)} /> : null}
                    {shownCols.map(({ c, i }) => (
                      <td className={cn(cellChips, colClass(i))} key={c.id}>
                        {cellBody(r.c[i] ?? {})}
                      </td>
                    ))}
                  </tr>
                </Fragment>
              )
            })
          ) : (
            <EmptyRow span={span} text={emptyText} action={emptyAction} onClear={filtered ? clear : undefined} />
          )}
        </tbody>
        {footer && pageRows.length > 0 && !loading ? (
          <tfoot>
            <tr>
              {on.select ? <td /> : null}
              {shownCols.map(({ c, i }, n) => (
                <td className={cn(n > 0 && 'font-mono', colClass(i))} key={c.id}>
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
    {moreRight ? <MoreRight box={box} /> : null}
    </div>
  )

  const body = (
    <>
      {hasBar ? (
        <FilterBar
          pipeline={pipeline}
          search={search ? { label: search, value: query, onChange: setQuery } : undefined}
          views={pills ? <QuickViews views={pills} active={active} onPick={setActive} /> : null}
          facets={facets}
          compact={fill || phone}
          more={more?.length ? <RowActions name={noun} actions={more} /> : null}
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
  return fill ? (
    <div ref={holder} className={filling ? 'tf-fill' : 'contents'}>
      {body}
    </div>
  ) : (
    body
  )
}

function shows(n: Element): boolean {
  const style = getComputedStyle(n)
  if (style.display === 'contents') return [...n.children].some(shows)
  return style.position !== 'fixed' && style.position !== 'absolute' && n.getBoundingClientRect().height > 1
}
