import { useState } from 'react'
import { useQcLog } from '@/shared/hooks/useQcLog'
import { TZ, hrs } from '@/shared/lib/format'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { Due, Status } from '@/shared/ui/Chip'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { CellButton, MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { RatingMarks, RatingsTable } from '@/shared/ui/RatingsTable'
import { Col } from './Frame'

interface Sample {
  id: string
  prop: string
  status: string
  with: string
  state: string
  due: number
  waits?: string
  why?: string
}

const SAMPLE: Sample[] = [
  { id: '4192254-2', prop: '118 Sara Ln, Johnstown', status: 'search', with: 'Sathya Moorthy', state: 'Working 42m', due: 15 },
  { id: '4192260-1', prop: '9 Elm St, Altoona', status: 'typing', with: 'Pavan Kumar', state: 'Not started', due: -3 },
  { id: '4192263-4', prop: '77 Ridge Rd, Ebensburg', status: 'docreq', with: 'Sathya Moorthy', state: 'Waiting 1d 4h', due: 20, waits: 'Doc Req', why: 'Deed book 412 page 88 cannot be read.' },
  { id: '4192270-1', prop: '4 Mill Ct, Windber', status: 'docreq', with: 'Uma Sankar', state: 'Waiting 3h', due: 30, waits: 'Doc Req', why: 'Plat map missing from the package.' },
  { id: '4192271-3', prop: '31 Oak Ave, Portage', status: 'hold', with: 'Pavan Kumar', state: 'Waiting 2d', due: 44, waits: 'Hold', why: 'Client asked us to stop until Friday.' },
]

const rowOf = (o: Sample): DataRow => ({
  id: o.id,
  label: `Order ${o.id}`,
  tone: o.waits ? 'waiting' : o.due < 0 ? 'late' : undefined,
  c: [
    { v: o.id, id: true, s: o.prop },
    { raw: <Status code={o.status} />, s: o.why, sort: o.status },
    { raw: <span className="inline-flex items-center gap-2"><Avatar small name={o.with} />{o.with}</span>, s: o.state, sort: o.with },
    { raw: <Due at={hrs(o.due)} zone={TZ} bare standing={o.waits ? 'paused' : undefined} />, sort: o.due },
  ],
})

const COLS = [{ l: 'Order', w: 200, card: 'primary' as const }, { l: 'Stage', w: 220, f: 1, card: 'secondary' as const }, { l: 'With', w: 180, card: 'secondary' as const }, { l: `Due (${TZ})`, w: 170, card: 'secondary' as const }]
const PLAIN = [{ l: 'Order', w: 140 }, { l: 'County', f: 1 }, { l: 'Status', w: 120 }]
const WIDE = ['Order', 'Received', 'Client', 'Product', 'County', 'State', 'Borrower', 'Parcel', 'Search by', 'Typed by', 'Sent'].map((l) => ({ l, w: 150 }))
const MONTHS = ['Jun', 'Jul', 'Aug']
const BILLED = [
  ['Meridian Lending', [1240, 980, 1310]],
  ['Keystone Abstract', [640, 720, 0]],
] as const

export function TableStates() {
  const [month, setMonth] = useState('')
  const [q, setQ] = useState('zzz')
  const ratings = useQcLog().data?.slice(0, 4) ?? []
  const first = ratings[0]
  return (
    <>
      <div className="gal-g2 items-start">
        <Col label="Loading">
          <DataTable noun="orders" min={420} cols={PLAIN} rows={[]} loading emptyText="No orders match." />
        </Col>
        <Col label="Empty">
          <DataTable noun="orders" min={420} cols={PLAIN} rows={[]} emptyText="No orders yet. They appear here as they are taken in." emptyAction={<Btn size="sm">New order</Btn>} />
        </Col>
      </div>
      <Col label="Empty with a filter on">
        <DataTable noun="orders" min={420} cols={PLAIN} rows={SAMPLE.map((o) => ({ id: o.id, c: [{ v: o.id, id: true }, { v: 'Cambria, PA' }, { raw: <Status code={o.status} /> }] }))} search="Search orders" query={q} onQuery={setQ} emptyText="No orders match. Clear the search to see all 5." />
      </Col>
      <Col label="Row tones, and cards on a phone: late draws nothing (the pill says it), waiting is a quiet fill">
        <DataTable noun="orders" min={640} mobile="cards" cols={COLS} rows={SAMPLE.map(rowOf)} emptyText="No orders match." />
      </Col>
      <Col label="Grouped, with no frame, inside a card">
        <Card>
          <CardHead title="Waiting on someone" />
          <DataTable noun="waiting orders" min={640} frame={false} paged={false} mobile="cards" cols={COLS} rows={SAMPLE.filter((o) => o.waits).map(rowOf)} groupBy={(r) => SAMPLE.find((o) => o.id === r.id)?.waits ?? ''} emptyText="Nothing is waiting on anyone." />
        </Card>
      </Col>
      <Col label="Wider than the page: the More columns cue, and a click under it still opens the row">
        <DataTable noun="orders" min={1650} cols={WIDE} rows={SAMPLE.map((o) => ({ id: o.id, label: `Order ${o.id}`, onClick: () => undefined, c: WIDE.map((c, i) => (i ? { v: `${c.l} of ${o.id}` } : { v: o.id, id: true })) }))} emptyText="No orders match." />
      </Col>
      <Col label="Matrix table: a pivot with a pinned first column, header buttons and a footer">
        <MatrixTable label="Billed by client and month" min={520} footer={['Total', ...MONTHS.map((_, i) => `$${BILLED.reduce((n, [, v]) => n + (v[i] ?? 0), 0)}`)]}>
          <thead>
            <tr>
              <Th>Client · USD</Th>
              {MONTHS.map((m) => (
                <Th key={m} num>
                  <CellButton className="min-h-6" title={month === m ? 'Show every month' : `Filter to ${m}`} onClick={() => setMonth(month === m ? '' : m)}>
                    {m}
                  </CellButton>
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {BILLED.map(([name, values]) => (
              <tr key={name}>
                <Th scope="row">{name}</Th>
                {values.map((v, i) => (
                  <td key={i} className="text-right font-mono tabular-nums">
                    {v ? `$${v}` : '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </MatrixTable>
      </Col>
      <Col label={<>Ratings table{first ? <>, and one mark on its own: <RatingMarks x={first} /></> : null}</>}>
        <RatingsTable rows={ratings} />
      </Col>
    </>
  )
}
