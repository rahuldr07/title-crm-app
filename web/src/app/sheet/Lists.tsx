import { useState } from 'react'
import { ASSIGN_STAGES } from '@/data/org'
import { useStageName } from '@/domain/company/naming'
import { deliveryOf, isOpen, orderState } from '@/domain/orders/orderState'
import { useOrders } from '@/domain/orders/orders'
import { stageCounts } from '@/domain/orders/stageCounts'
import { findPerson, useStaff, whoName } from '@/domain/people/roster'
import { TZ, money } from '@/shared/lib/format'
import { DEFAULT_RANGE } from '@/shared/lib/range'
import { Owners } from '@/shared/ui/Avatar'
import { LinkButton } from '@/shared/ui/Button'
import { Due, Status } from '@/shared/ui/Chip'
import { Combobox } from '@/shared/ui/Combobox'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { FilterBar, StagePipeline } from '@/shared/ui/FilterBar'
import { RangeBar } from '@/shared/ui/RangeBar'
import { RowActions } from '@/shared/ui/RowActions'
import { Section } from './Frame'
import { TableStates } from './TableStates'

const uniq = (xs: string[]) => [...new Set(xs)].sort()
const noop = () => undefined

const SORTS = [
  ['due', 'Due first'],
  ['new', 'Newest first'],
] as const

function Chips() {
  const orders = useOrders().filter(isOpen)
  const [clients, setClients] = useState<string[]>(['MGR'])
  const [products, setProducts] = useState<string[]>([])
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<'due' | 'new'>('due')
  const shown = orders.filter((o) => (!clients.length || clients.includes(o.cl)) && (!products.length || products.includes(o.pr)) && (!q || `${o.id} ${o.prop}`.toLowerCase().includes(q.toLowerCase())))
  const tags = [...clients.map((v) => ({ key: `c${v}`, label: `Client: ${v}`, onRemove: () => setClients(clients.filter((x) => x !== v)) })), ...products.map((v) => ({ key: `p${v}`, label: `Product: ${v}`, onRemove: () => setProducts(products.filter((x) => x !== v)) }))]
  const clear = () => {
    setClients([])
    setProducts([])
    setQ('')
  }
  return (
    <DataTable
      noun="orders"
      min={560}
      paged={false}
      cols={[{ l: 'Order', w: 150 }, { l: 'Property', f: 1 }, { l: 'Client', w: 110 }]}
      rows={shown.slice(0, 4).map((o) => ({ id: o.id, c: [{ v: o.id, id: true }, { v: o.prop }, { v: o.cl }] }))}
      emptyText="No orders match these filters."
      emptyAction={<LinkButton onClick={clear}>Clear all</LinkButton>}
      bar={(view) => (
        <FilterBar
          mode="chips"
          label="Filter the orders"
          search={{ label: 'Search order # or property', value: q, onChange: setQ }}
          facets={
            <>
              <Combobox facet multi search label="Client" options={uniq(orders.map((o) => o.cl)).map((v) => ({ v, label: v }))} value={clients} onChange={setClients} />
              <Combobox facet multi label="Product" options={uniq(orders.map((o) => o.pr)).map((v) => ({ v, label: v }))} value={products} onChange={setProducts} />
            </>
          }
          sort={<Combobox label="Sort" options={SORTS} value={sort} onChange={setSort} />}
          tags={tags}
          summary={`Showing ${Math.min(shown.length, 4)} of ${orders.length}`}
          onClear={tags.length || q ? clear : undefined}
          onSave={noop}
          view={view}
        />
      )}
    />
  )
}

export function Tables() {
  const stageName = useStageName()
  const staff = useStaff()
  const orders = useOrders()
  const [stages, setStages] = useState<string[]>([])
  const [clients, setClients] = useState<string[]>(['MGR'])
  const [products, setProducts] = useState<string[]>([])
  const [counties, setCounties] = useState<string[]>([])
  const [range, setRange] = useState(DEFAULT_RANGE)
  const open = orders.filter(isOpen)
  const fit = (o: (typeof orders)[number]) => (!clients.length || clients.includes(o.cl)) && (!products.length || products.includes(o.pr)) && (!counties.length || counties.includes(o.co))
  const shown = open.filter((o) => fit(o) && (!stages.length || stages.includes(o.stt))).sort((a, b) => a.due.getTime() - b.due.getTime())
  const facet = (label: string, key: 'cl' | 'pr' | 'co', value: string[], set: (v: string[]) => void) => (
    <Combobox facet multi label={label} options={uniq(open.map((o) => o[key])).map((v) => ({ v, label: v, meta: String(open.filter((o) => o[key] === v).length) }))} value={value} onChange={set} />
  )
  const rows: DataRow[] = shown.map((o) => ({
    id: o.id,
    k: [orderState(o), o.stt],
    label: `Order ${o.id}`,
    onClick: noop,
    c: [
      { v: o.id, id: true, s: o.cl },
      { v: o.pr },
      { v: o.prop, s: [o.co, o.st].filter(Boolean).join(', ') },
      { raw: <Status code={o.stt} />, sort: o.stt },
      { raw: <Due at={o.due} sent={deliveryOf(o)} zone={TZ} bare />, sort: o.due.getTime() },
      {
        raw: (
          <Owners
            stages={ASSIGN_STAGES.map((s) => {
              const id = o.a[s]
              return { name: id ? whoName(id) : null, conflict: !!findPerson(staff, id)?.conflict && (s === 'Typing' || s === 'Typing QC'), title: `${stageName(s)}: ${id ? whoName(id) : 'unassigned'}` }
            })}
          />
        ),
      },
      { v: money(o.fee), mono: true, sort: o.fee },
      { raw: <RowActions name={`order ${o.id}`} actions={[{ label: 'Open', onSelect: noop }, { label: 'Reassign', hint: 'Opens the person picker', onSelect: noop }, { label: 'Cancel', refused: 'Only a lead can cancel an order.', danger: true, onSelect: noop }]} /> },
    ],
  }))
  const count = (k: string) => rows.filter((r) => (r.k as string[]).includes(k)).length
  const set = [...(stages.length ? [`in ${stages.join(', ')}`] : []), ...(clients.length ? [`for ${clients.join(', ')}`] : []), ...(products.length ? [`${products.join(', ')} only`] : []), ...(counties.length ? [`in ${counties.join(', ')}`] : [])]
  return (
    <Section id="tables" n="18" title="Tables" intro="One DataTable for every list: a quiet bar with search, quick views and filters, a header that stays, rows at the person's own density, and a page that never scrolls sideways. Tick a row for the bulk bar; narrow the window for the More columns cue.">
      <DataTable
        noun="orders"
        min={1040}
        cols={[{ l: 'Order', w: 130 }, { l: 'Product', w: 95 }, { l: 'Property', w: 200, f: 1.4 }, { l: 'Stage', w: 130 }, { l: `Due (${TZ})`, w: 170 }, { l: 'Stage owners', w: 170, sort: false }, { l: 'Fee', w: 100, num: true }, { l: '', w: 56, pin: 'end', sort: false }]}
        rows={rows}
        total={open.length}
        search="Search orders"
        features={{ select: true }}
        pills={[
          { key: 'all', label: 'All', count: rows.length },
          { key: 'late', label: 'Past due', count: count('late'), urgent: true },
          { key: 'soon', label: 'Due soon', count: count('soon') },
          { key: 'hold', label: 'Waiting', count: count('hold') + count('docreq'), tone: 'waiting' },
          { key: 'search', label: stageName('Search'), count: count('search') },
          { key: 'typing', label: stageName('Typing'), count: count('typing') },
        ]}
        pipeline={<StagePipeline counts={stageCounts(orders, fit)} chosen={stages} onToggle={(c) => setStages(stages.includes(c) ? stages.filter((x) => x !== c) : [...stages, c])} onClear={() => setStages([])} />}
        facets={
          <>
            {facet('Client', 'cl', clients, setClients)}
            {facet('Product', 'pr', products, setProducts)}
            {facet('County', 'co', counties, setCounties)}
          </>
        }
        parts={set}
        onClear={
          set.length
            ? () => {
                setStages([])
                setClients([])
                setProducts([])
                setCounties([])
              }
            : undefined
        }
        more={[{ label: 'Export', onSelect: noop }]}
        footer={['Total', '', '', '', '', '', money(shown.reduce((n, o) => n + o.fee, 0)), '']}
        below={<LinkButton>Show the delivered orders too</LinkButton>}
        emptyText="No open orders. New ones appear here as they are taken in."
      />
      <span className="gal-label">The bar in chips mode: every filter out, the set values as removable tags, a sort and Save as view</span>
      <Chips />
      <span className="gal-label">A date range above a report</span>
      <RangeBar id="gal-range" value={range} onChange={setRange} note="sample history" />
      <TableStates />
    </Section>
  )
}
