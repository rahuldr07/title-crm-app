import type { ReactNode } from 'react'

type SortValue = string | number | undefined

export const sortValue = (c: { v?: ReactNode; sort?: string | number | undefined } | undefined): SortValue => {
  if (c?.sort !== undefined) return c.sort
  if (typeof c?.v === 'number') return c.v
  const t = typeof c?.v === 'string' ? c.v.trim() : ''
  if (!t || t === '—') return undefined
  const n = Number(t.replace(/[$₹,\s]/g, '').replace('−', '-'))
  return Number.isFinite(n) ? n : t
}

export const bySortValue = (a: SortValue, b: SortValue): number =>
  typeof a === 'number' && typeof b === 'number'
    ? a - b
    : typeof a === 'number'
      ? -1
      : typeof b === 'number'
        ? 1
        : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })

