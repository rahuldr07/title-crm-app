import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTable, type SortingState } from '@tanstack/react-table'
import { cn } from '@/shared/lib/cn'
import { bySortValue, sortValue } from '@/shared/lib/tableSort'
import { QuickViews } from './QuickViews'
import { pressable } from './pressable'
import { EmptyRow, FootRow, NoHead, PillTiles, ResetAnd, SkeletonRows, TileChips, cellBody, type Cell } from './TableCells'
import { FilterBar, ViewMenu } from './FilterBar'
import { groupsOf } from '@/shared/lib/groups'
import { resetWidths, setShown, setSize, useTablePrefs, type PageSize } from './tablePrefs'
import { cellText, clampPage, contentAfter, featuresOf, footMode, leadClass, SHORT_LIST } from '@/shared/lib/tableGrid'
import { useRowPick } from './useRowPick'
import { TickAll, TickRow } from './BulkBar'
import { QueueEnd, RetryLine, TableFoot, TotalsLine } from './TableFoot'
import { useSayQueue, useTableSay } from './useTableSay'
import { useTableKeys } from './useTableKeys'
import { shows, useGrow, useSentinel } from './tableDom'
import { useFlash, useNoteOnOpen, useRestoreOnReturn } from './tableReturn'
import { HeadCell, useColumnWidths } from './TableHead'
import { HIDE_BELOW, MoreRight, TableCards } from './TableCards'
import { useMoreRight } from '@/shared/hooks/useMoreRight'
import { useStickToPage } from '@/shared/hooks/useStickToPage'
import { colId, resolve, serverSortOf, serverSorting, stock, textOf, type DataTableProps } from './tableModel'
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

const TONE: Partial<Record<'waiting' | 'late', string>> = { waiting: 'is-waiting' }

export function DataTable({
  cols,
  rows: rowsIn,
  pills,
  tiles,
  reset,
  serial = true,
  pageSize,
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
  countNoun,
  total,
  min = 860,
  emptyText,
  emptyAction,
  loading,
  frame = true,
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
  bar,
  kind,
  server,
}: DataTableProps) {
  const phone = useMediaQuery('(max-width: 639px)')
  const cards = mobile === 'cards' && phone
  const box = useRef<HTMLDivElement>(null)
  const { rows, track } = useNoteOnOpen(rowsIn, noun, box)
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
  const [localSort, setSorting] = useState<SortingState>([])
  const prefs = useTablePrefs()
  const on = featuresOf(features, paged)
  const size = paged ? (pageSize ?? prefs.size ?? 25) : Math.max(rows.length, 1)
  const sorting = server ? serverSorting(cols, server) : localSort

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
  const sorts = cols.map((c, i) => (server ? (c.skey ? 1 : 0) : c.sort !== false && rows.some((r) => sortValue(r.c[i]) !== undefined) ? 1 : 0)).join('')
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

  const idsKey = server ? '' : byPill.map((r) => r.id).join(' ')
  const keyFor = (sort: SortingState) => `${size}\n${query}\n${JSON.stringify(sort)}\n${idsKey}`
  const pageKey = keyFor(sorting)
  const [page, setPage] = useState({ key: pageKey, index: 0 })
  if (page.key !== pageKey) setPage({ key: pageKey, index: 0 })
  const q = query.trim().toLowerCase()
  const count = server ? server.matched : q ? byPill.filter((r) => textOf(r).includes(q)).length : byPill.length
  const pageIndex = clampPage(givenPage ?? (page.key === pageKey ? page.index : 0), count, size)
  const keyed = useRef(pageKey)
  useEffect(() => {
    if (keyed.current === pageKey) return
    keyed.current = pageKey
    if (givenPage) onPage?.(0)
  }, [pageKey, givenPage, onPage])
  useEffect(() => {
    if (count && !loading && !server?.fetching && givenPage !== undefined && givenPage !== pageIndex && keyed.current === pageKey) onPage?.(pageIndex)
  }, [count, loading, server?.fetching, givenPage, pageIndex, pageKey, onPage])
  const grow = cards || kind === 'queue'
  const { chunks, bump, setChunks } = useGrow(pageKey)
  const pagination = grow && !server ? { pageIndex: 0, pageSize: size * chunks } : { pageIndex, pageSize: size }
  const [flash, setFlash] = useFlash()
  const { said, say, hush, hushed, asking, taken } = useSayQueue()
  const loadMore = () => (asking(), server ? server.more?.() : bump())
  useRestoreOnReturn({ noun, ready: !loading && rows.length > 0, box, track, now: { page: pageIndex, chunks, sort: sorting }, apply: (b) => { const key = keyFor(b.sort); setSorting(b.sort); if (givenPage === undefined) setPage({ key, index: b.page }); setChunks(b.chunks, key) }, hush, flash: setFlash })

  const table = useTable({
    features: stock,
    columns,
    data: byPill,
    getRowId: (r) => r.id,
    ...(server ? { manualSorting: true, manualFiltering: true, manualPagination: true, rowCount: server.matched } : {}),
    state: { sorting, globalFilter: server ? '' : query, pagination, columnVisibility },
    onSortingChange: (u) => (server ? server.onSort?.(...serverSortOf(cols, resolve(u, sorting))) : setSorting(resolve(u, sorting))),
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
  const numbered = serial && !cards
  const lead = (on.select ? 1 : 0) + (numbered ? 1 : 0)
  const firstNo = grow && !server ? 1 : pageIndex * size + 1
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
  const matched = server ? server.matched : table.getFilteredRowModel().rows.length
  const queueMore = server ? !!server.more : kind === 'queue' && matched > pageRows.length
  const { live, all, at, tick, setPicked, copy, keys, inOrder } = useRowPick({
    say: (text) => say(text, 'row'),
    more: queueMore ? loadMore : undefined,
    on,
    inOrder: table.getPrePaginatedRowModel().rows.map((r) => r.original),
    pageRows: pageRows.map((r) => r.original),
    box,
    noun,
    head: shownCols.map(({ i }) => cols[i]?.l ?? ''),
    pickCells: (r) => shownCols.map(({ i }) => cellText(r.c[i])),
  })

  const { stack: stackBox, onBox: turn, onStack: clearOnEsc } = useTableKeys({
    box,
    keysOn: on.keys,
    select: on.select,
    picked: live.size,
    keys,
    tick,
    focused: () => (at === undefined ? undefined : pageRows[at]?.original.id),
    turn: grow ? undefined : (way) => table.setPageIndex(clampPage(pageIndex + way, matched, size)),
    more: queueMore ? loadMore : undefined,
    shown: pageRows.length,
    clear: () => setPicked(new Set()),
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
  const pill = pills?.find((p) => p.key === active)
  const onlySearch = !!query.trim() && active === homePill && !onClear
  const saidAbove = !bar && hasBar && filtered && matched === 0 && rows.length > 0
  const wording = [...(pill && active !== 'all' ? [pill.said ?? pill.label.toLowerCase()] : []), ...parts, ...(query.trim() ? [`matching “${query.trim()}”`] : [])]
  const noneText = saidAbove ? `No ${noun}${wording.length ? ` ${wording.join(', ')}` : ''}.` : emptyText

  const span = shownCols.length + lead
  const colClass = (i: number) => cn(cols[i]?.hideBelow && HIDE_BELOW[cols[i].hideBelow], cols[i]?.pin && 'tf-cell-pin', cols[i]?.num && 'tf-num') || undefined
  const squeeze = phone && cols.some((c) => c.hideBelow)
  const moreRight = useMoreRight(box, `${cards}${span}${pageRows.length}`)
  const pageSticky = useStickToPage(box, filling, `${cards}${span}${pageRows.length}`)
  const foots = typeof footer === 'function' ? footer(table.getFilteredRowModel().rows.map((r) => r.original.id)) : footer
  const sentinel = useSentinel(queueMore && !server?.fetching, loadMore, server ? pageRows.length : chunks, filling ? box : null)
  const end = kind === 'queue' && matched > size ? <QueueEnd ref={sentinel} next={queueMore ? Math.min(size, matched - pageRows.length) : 0} total={matched} noun={countNoun ?? noun} /> : null
  const grid = cards ? (
    <TableCards cols={shownCols.map(({ i }) => cols[i] ?? { l: '' })} rows={pageRows.map((r) => ({ ...r.original, className: cn(r.original.className, r.original.tone && TONE[r.original.tone], flash === r.id && 'is-back'), c: shownCols.map(({ i }) => r.original.c[i] ?? {}), ...(heads.has(r.id) ? { head: heads.get(r.id), count: sizes.get(heads.get(r.id) ?? '') } : {}) }))} noun={noun} emptyText={noneText} empty={emptyAction} />
  ) : (
    <div className="tf-table-box" data-edge={moreRight ? '' : undefined}>
    <div ref={box} role="region" aria-label={on.keys ? `${noun}. Arrow keys move${on.select ? ', Space selects' : ''}, Enter opens.` : `${noun}, scrolls sideways`} tabIndex={0} onKeyDown={turn} className={cn('tf-table-wrap', filling ? 'overflow-auto' : pageSticky && 'tf-table-wrap--page', !frame && 'tf-table-wrap--bare')}>
      <table
        className={cn('tf-table tf-table--sticky tf-table--pin', leadClass(on.select, numbered), fixed && 'tf-table--fixed')}
        aria-label={noun}
        aria-busy={loading || server?.fetching || undefined}
        style={fixed ? { tableLayout: 'fixed', width: tableWidth, minWidth: '100%' } : { minWidth: squeeze ? '100%' : min }}
      >
        <thead>
          <tr>
            {on.select ? (
              <TickAll label={server && inOrder.length < matched ? `Select all ${inOrder.length} loaded ${noun}` : `Select all ${matched} ${noun}`} all={all} some={live.size > 0} onChange={() => setPicked(all ? new Set() : new Set(inOrder.map((r) => r.id)))} />
            ) : null}
            {numbered ? <NoHead /> : null}
            {shownCols.map(({ c, i }, n) => {
              const label = cols[i]?.l ?? ''
              const dir = c.getIsSorted()
              return (
                <HeadCell
                  key={c.id}
                  className={colClass(i)}
                  label={cols[i]?.head ?? label}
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
                      <th colSpan={span} scope="rowgroup">
                        {head} <span>{sizes.get(head)}</span>
                      </th>
                    </tr>
                  )}
                  <tr
                    data-row-id={r.id}
                    className={cn(r.onClick && 'is-click', ri === at && 'is-focus', r.className, r.tone && TONE[r.tone], flash === r.id && 'is-back')}
                    {...(r.onClick ? { ...pressable(r.onClick), 'aria-label': r.label } : {})}
                    role="row"
                    aria-selected={on.select ? live.has(r.id) : undefined}
                  >
                    {on.select ? <TickRow label={`Select ${r.label ?? r.id}`} on={live.has(r.id)} onTick={(range) => tick(r.id, range)} /> : null}
                    {numbered ? <td className="tf-table__no">{firstNo + ri}</td> : null}
                    {shownCols.map(({ c, i }) => (
                      <td className={colClass(i)} key={c.id}>
                        {cellBody(r.c[i] ?? {})}
                      </td>
                    ))}
                  </tr>
                </Fragment>
              )
            })
          ) : (
            <EmptyRow span={span} text={noneText} action={emptyAction} onClear={filtered ? clear : undefined} clearLabel={onlySearch ? 'Clear the search' : 'Clear filters'} />
          )}
        </tbody>
        {foots && pageRows.length > 0 && !loading ? <FootRow lead={lead} scope={count > size} cells={shownCols.map(({ c, i }) => ({ id: c.id, cls: colClass(i), body: foots[i] }))} /> : null}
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
      {cards ? null : end}
    </div>
    {moreRight ? <MoreRight /> : null}
    </div>
  )

  const base = total ?? rows.length
  const hideable = table.getAllLeafColumns().filter((c) => c.getCanHide())
  const sizing = on.sizes && !pageSize && base > SHORT_LIST
  const viewMenu =
    hideable.length || sizing ? (
      <ViewMenu
        columns={hideable.map((c) => ({ id: c.id, label: c.id, shown: c.getIsVisible(), toggle: (on) => c.toggleVisibility(on) }))}
        {...(sizing ? { size, onSize: (n: PageSize) => setSize(n) } : {})}
      />
    ) : null
  const mode = footMode({ loading: !!loading && (base > SHORT_LIST || filtered), selected: live.size, matched, base, filtered })
  useTableSay({ say, page: pageIndex, pages: table.getPageCount(), size, matched, shown: pageRows.length, picked: live.size, grow, noun: countNoun ?? noun, hushed, taken })
  const body = (
    <>
      {tiles && pills ? <PillTiles noun={noun} pills={pills} active={active} onPick={setActive} /> : null}
      {bar ? bar(viewMenu) : hasBar ? (
        <FilterBar
          pipeline={pipeline}
          search={search ? { label: search, value: query, onChange: setQuery } : undefined}
          views={pills && !tiles ? <QuickViews views={pills} active={active} onPick={setActive} /> : pills ? <TileChips pills={pills} active={active} onPick={setActive} /> : null}
          facets={facets}
          compact={fill || phone}
          more={more?.length ? <RowActions name={noun} actions={more} /> : null}
          view={<ResetAnd label={reset} onReset={filtered ? clear : undefined}>{viewMenu}</ResetAnd>}
        />
      ) : null}

      <div ref={stackBox} className="tf-table-stack" data-foot={mode !== 'none' ? '' : undefined} onKeyDown={clearOnEsc}>
      {foots && cards && matched > 0 ? <TotalsLine scope={count > size} items={shownCols.flatMap(({ i }, n) => (n > 0 && foots[i] ? [{ label: cols[i]?.l ?? '', value: foots[i] }] : []))} /> : null}
      {grid}
      {cards ? end : null}
      {server?.failed ? <RetryLine kept={rows.length > 0} onRetry={server.onRetry} /> : null}
      <TableFoot
        queue={kind === 'queue'}
        mode={mode}
        noun={countNoun ?? noun}
        label={noun}
        matched={matched}
        den={den}
        index={pageIndex}
        size={size}
        count={table.getPageCount()}
        shown={pageRows.length}
        cards={cards}
        selected={live.size}
        partial={!!server && rows.length < matched}
        spoken={said}
        clearLabel={onlySearch ? 'Clear the search' : 'Clear filters'}
        onPage={(i) => table.setPageIndex(i)}
        onMore={loadMore}
        came={flash}
        onClear={clear}
        onCopy={copy}
        onDrop={() => setPicked(new Set())}
      />
      </div>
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
