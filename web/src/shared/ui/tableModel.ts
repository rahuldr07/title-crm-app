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
  type Updater,
} from '@tanstack/react-table'
import type { DataRow } from './DataTable'
import type { TableFeatures } from '@/shared/lib/tableGrid'
import type { Breakpoint } from './TableCards'
import type { RowAction } from './RowActions'

export interface Col {
  l: string
  w?: number
  f?: number
  sort?: boolean
  hide?: boolean
  pin?: 'end'
  hideBelow?: Breakpoint
  card?: 'primary' | 'secondary' | 'hide'
  num?: boolean
}

interface TablePill {
  key: string
  label: string
  said?: string
  count?: number
  urgent?: boolean
  tone?: 'waiting'
}

export interface DataTableProps {
  cols: Col[]
  rows: DataRow[]
  pills?: TablePill[]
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
  onOrder?: (ids: string[]) => void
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

