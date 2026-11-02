import { inBar } from '@/shared/ui/style'
import { useStageName } from '@/domain/company/naming'
import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Avatar } from '@/shared/ui/Avatar'
import { Pill } from '@/shared/ui/Button'
import { Input } from '@/shared/ui/Controls'
import { whoName } from '@/domain/people/roster'
import type { Arrival } from '@/domain/assignment/day'
import { DataTable } from '@/shared/ui/DataTable'
import { fmtHour } from '@/shared/lib/format'
import { Inline } from '@/shared/ui/Layout'
import { filterSummary } from '@/shared/lib/filterSummary'
import { FilterBar } from '@/shared/ui/FilterBar'

export interface WorkItem {
  o: Arrival
  fin: boolean
  hr: number
  who?: string
  stage?: string
}

const HEAD = {
  who: { l: 'Owner', w: 170, f: 0 },
  stage: { l: 'Stage', w: 140, f: 0 },
}

export function WorkTable({
  items,
  mode,
  min,
  emptyText,
  onOpen,
}: {
  items: WorkItem[]
  mode: keyof typeof HEAD
  min: number
  emptyText: string
  onOpen: (orderId: string) => void
}) {
  const navigate = useGo()
  const stageName = useStageName()
  return (
    <DataTable
      noun="stage tasks"
      numbered
      min={min}
      cols={[
        { l: 'Order', w: 150, f: 0 },
        HEAD[mode],
        { l: 'Product', w: 100, f: 0 },
        { l: 'State', w: 90, f: 0 },
        { l: 'Arrived', w: mode === 'who' ? 120 : 130, f: 0 },
        { l: 'Status' },
      ]}
      rows={items.map((item, idx) => {
        const owner = whoName(item.who ?? '')
        return {
          id: `${item.o.id}-${idx}`,
          onClick: () => onOpen(item.o.id),
          c: [
            { v: item.o.id, mono: true, s: item.o.cl },
            mode === 'who'
              ? {
                  raw: (
                    <Inline gap={7}>
                      <Avatar
                        name={owner}
                        title={`Open ${owner}`}
                        style={{ width: 21, height: 21, fontSize: 'var(--t-mini)' }}
                        onClick={() => item.who && navigate({ to: '/staff/$personId', params: { personId: item.who } })}
                      />
                      <div className="v text-small">{owner}</div>
                    </Inline>
                  ),
                  sort: owner,
                }
              : { v: stageName(item.stage ?? '') },
            { v: item.o.pr },
            { v: item.o.st, mono: true },
            { v: fmtHour(item.hr), mono: true, sort: item.hr },
            item.fin ? { v: 'Completed', chip: 'v' } : { v: 'Pending', chip: 'r' },
          ],
        }
      })}
      emptyText={emptyText}
    />
  )
}

export function WorkFilter({
  filter,
  onFilter,
  counts,
  query,
  onQuery,
  shown,
  total,
}: {
  filter: string
  onFilter: (f: string) => void
  counts: { all: number; done: number; pend: number }
  query: string
  onQuery: (q: string) => void
  shown: number
  total: number
}) {
  const pills: [string, string, number][] = [
    ['all', 'All', counts.all],
    ['done', 'Completed', counts.done],
    ['pend', 'Pending', counts.pend],
  ]
  return (
    <>
      <FilterBar
        label="Filter tasks"
        summary={filterSummary(shown, total, 'stage tasks', [])}
        facets={<>
        {pills.map(([k, label, n]) => (
          <Pill key={k} on={filter === k} urgent={k === 'pend' && !!counts.pend} count={n} onClick={() => onFilter(k)}>
            {label}
          </Pill>
        ))}
        <>
          <Input
            className={inBar}
            label="Search order number"
            placeholder="Search order number"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
          />
        </>
      </>} />
    </>
  )
}

export function useWorkFilter() {
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const match = (items: WorkItem[]) => {
    const q = query.trim().toLowerCase()
    return items.filter((i) => {
      if (filter === 'done' && !i.fin) return false
      if (filter === 'pend' && i.fin) return false
      return !q || i.o.id.toLowerCase().includes(q)
    })
  }
  const empty = (base: string) =>
    filter !== 'all' || query.trim()
      ? `${base} Pick All or clear the search to see every stage task.`
      : `${base} Stage tasks appear here as soon as the engine assigns them.`
  return { filter, setFilter, query, setQuery, match, empty }
}
