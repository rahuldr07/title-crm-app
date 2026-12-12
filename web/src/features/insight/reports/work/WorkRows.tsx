import { useStageName } from '@/domain/company/naming'
import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Avatar } from '@/shared/ui/Avatar'
import { Pill } from '@/shared/ui/Button'
import { whoName } from '@/domain/people/roster'
import type { Arrival } from '@/domain/assignment/day'
import { DataTable } from '@/shared/ui/DataTable'
import type { DataTableProps } from '@/shared/ui/tableModel'
import { fmtHour } from '@/shared/lib/format'
import { Inline } from '@/shared/ui/Layout'
import { FilterBar } from '@/shared/ui/FilterBar'
import { BarList, Legend } from '@/shared/ui/BarCharts'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { useLiveWork } from '@/domain/orders/liveWork'
import { useVariant } from '@/shared/lib/appearance'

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
  narrowed,
}: {
  items: WorkItem[]
  mode: keyof typeof HEAD
  min: number
  emptyText: string
  onOpen: (orderId: string) => void
  narrowed: Pick<DataTableProps, 'total' | 'onClear'>
}) {
  const navigate = useGo()
  const stageName = useStageName()
  return (
    <DataTable
      noun="stage tasks"
      {...narrowed}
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
            { v: item.o.id, id: true, s: item.o.cl },
            mode === 'who'
              ? {
                  raw: (
                    <Inline gap={7}>
                      <Avatar
                        name={owner}
                        title={`Open ${owner}`}
                        style={{ width: 21, height: 21, fontSize: 'var(--text-xs)' }}
                        onClick={() => item.who && navigate({ to: '/people/$personId', params: { personId: item.who } })}
                      />
                      <div className="text-13">{owner}</div>
                    </Inline>
                  ),
                  sort: owner,
                }
              : { v: stageName(item.stage ?? '') },
            { v: item.o.pr },
            { v: item.o.st, mono: true },
            { v: fmtHour(item.hr), sort: item.hr },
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
}: {
  filter: string
  onFilter: (f: string) => void
  counts: { all: number; done: number; pend: number }
  query: string
  onQuery: (q: string) => void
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
        search={{ label: 'Search order number', value: query, onChange: onQuery }}
        facets={<>
        {pills.map(([k, label, n]) => (
          <Pill key={k} on={filter === k} urgent={k === 'pend' && !!counts.pend} count={n} onClick={() => onFilter(k)}>
            {label}
          </Pill>
        ))}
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
  const narrowed = (total: number): Pick<DataTableProps, 'total' | 'onClear'> => ({
    total,
    onClear:
      filter !== 'all' || query.trim()
        ? () => {
            setFilter('all')
            setQuery('')
          }
        : undefined,
  })
  return { filter, setFilter, query, setQuery, match, empty, narrowed }
}

export function DeptChart() {
  const reference = useVariant() === 'reference'
  const stageName = useStageName()
  const rows = useLiveWork().depts.filter((x) => x.tot)
  if (!rows.length) return null
  return (
    <Card top={18}>
      <CardHead
        title={reference ? 'Department progress' : 'Stage tasks finished, by department'}
        actions={
          <Legend
            items={[
              { name: 'Finished', tone: 'accent' },
              { name: 'Still in hand', tone: 'rest' },
            ]}
          />
        }
      />
      <CardBody>
        <BarList
          label="Stage tasks finished and still in hand today, by department"
          max={Math.max(...rows.map((x) => x.tot))}
          rows={rows.map((x) => ({
            id: x.d,
            label: stageName(x.d),
            sub: x.staff.length ? `${x.avail} of ${x.staff.length} available` : 'nobody in',
            segs: [
              { tone: 'accent', value: x.done },
              { tone: 'rest', value: x.pend },
            ],
            value: x.done,
            valueSub: `${x.pend} in hand`,
          }))}
        />
      </CardBody>
    </Card>
  )
}
