import type { ReactNode } from 'react'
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
  type SortingState,
  type Updater,
} from '@tanstack/react-table'
import type { DataRow } from './DataTable'
import type { TableFeatures } from '@/shared/lib/tableGrid'
import type { Breakpoint } from './TableCards'
import type { RowAction } from './RowActions'

export interface Col {
  l: string
  head?: ReactNode
  w?: number
  f?: number
  sort?: boolean
  hide?: boolean
  pin?: 'end'
  hideBelow?: Breakpoint
  card?: 'primary' | 'secondary' | 'hide'
  num?: boolean
  skey?: string
}

interface ServerList {
  matched: number
  sort?: { key: string; desc: boolean } | undefined
  onSort?: (key: string | undefined, desc: boolean) => void
  more?: (() => void) | undefined
  fetching?: boolean
  failed?: boolean
  onRetry?: () => void
}

interface TablePill {
  key: string
  label: string
  said?: string
  detail?: string
  chip?: boolean
  count?: number
  urgent?: boolean
  tone?: 'waiting'
  meaning?: 'ok' | 'warn' | 'bad'
}

export interface DataTableProps {
  cols: Col[]
  rows: DataRow[]
  pills?: TablePill[]
  tiles?: boolean
  reset?: string
  serial?: boolean
  pageSize?: number
  activePill?: string
  homePill?: string
  onPill?: (key: string) => void
  pipeline?: ReactNode
  facets?: ReactNode
  parts?: string[]
  onClear?: (() => void) | undefined
  search?: string
  query?: string
  onQuery?: (q: string) => void
  noun?: string
  countNoun?: string
  total?: number
  min?: number
  emptyText: string
  emptyAction?: ReactNode
  loading?: boolean
  frame?: boolean
  below?: ReactNode
  footer?: ReactNode[] | ((ids: string[]) => ReactNode[])
  paged?: boolean
  features?: Partial<TableFeatures>
  fill?: boolean
  mobile?: 'cards'
  more?: RowAction[]
  page?: number
  onPage?: (index: number) => void
  groupBy?: (row: DataRow) => string
  bar?: (view: ReactNode) => ReactNode
  kind?: 'queue'
  server?: ServerList
}

export const stock = tableFeatures({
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

export const textOf = (r: DataRow): string => {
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

export const resolve = <T,>(u: Updater<T>, prev: T): T => (typeof u === 'function' ? (u as (p: T) => T)(prev) : u)

export const colId = (c: Col, i: number) => c.l || `#${i}`


export const serverSorting = (cols: readonly Col[], server: ServerList): SortingState => {
  const at = server.sort ? cols.findIndex((c) => c.skey === server.sort?.key) : -1
  return server.sort && at >= 0 ? [{ id: colId(cols[at] ?? { l: '' }, at), desc: server.sort.desc }] : []
}

export const serverSortOf = (cols: readonly Col[], next: SortingState): [string | undefined, boolean] => {
  const at = cols.findIndex((c, i) => colId(c, i) === next[0]?.id)
  return [cols[at]?.skey, !!next[0]?.desc]
}
