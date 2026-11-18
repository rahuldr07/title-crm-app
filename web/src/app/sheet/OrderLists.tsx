import { useState } from 'react'
import type { DeskPerson } from '@/domain/orders/desk.api'
import { stageSummary } from '@/domain/orders/desk'
import { standingOf } from '@/domain/orders/orderState'
import { useOrders } from '@/domain/orders/orders'
import { OrderPeek } from '@/features/production/orders/OrderPeek'
import { wallNow } from '@/shared/lib/clock'
import { TZ, hrs } from '@/shared/lib/format'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { Due, Status } from '@/shared/ui/Chip'
import { Textarea } from '@/shared/ui/Controls'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Kanban } from '@/shared/ui/Kanban'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { QuickViews } from '@/shared/ui/QuickViews'
import { StageTiles } from '@/shared/ui/WorkDesk'
import { Section } from './Frame'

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
  k: o.waits ? 'waiting' : 'open',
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

const DESK: DeskPerson[] = [
  ['Sathya Moorthy', 'working', 'search', 60],
  ['Uma Sankar', 'working', 'search', -20],
  ['JP Ramesh', 'working', 'search_qc', 45],
  ['Pavan Kumar', 'idle', null, 0],
  ['Damodaran M', 'working', 'typing_qc', 90],
].map(([name, state, stage, mins], i) => ({
  account_id: `a${i}`,
  name: name as string,
  department_ids: [stage ? 'x' : 'typing'],
  state: state as DeskPerson['state'],
  working: stage ? { order_id: `o${i}`, number: '4192254-2', address: '118 Sara Ln', stage: stage as string, since: wallNow().toISOString(), checkpoint_at: new Date(wallNow().getTime() + (mins as number) * 60000).toISOString() } : null,
  last_action_at: null,
  last_action: null,
  to_do: 3,
  behind: 0,
  finished_today: 2,
}))

function Board() {
  const [items, setItems] = useState(SAMPLE)
  return (
    <Kanban
      label="Orders board"
      columns={[
        { key: 'search', label: 'Search' },
        { key: 'typing', label: 'Typing' },
        { key: 'rts', label: 'RTS', empty: 'Nothing ready to send.' },
        { key: 'docreq', label: 'Doc Req' },
        { key: 'hold', label: 'Hold' },
      ]}
      lanes={[
        { key: 'work', label: 'In work', columns: ['search', 'typing', 'rts'] },
        { key: 'waiting', label: 'Waiting', tone: 'waiting', columns: ['docreq', 'hold'] },
      ]}
      items={items}
      idOf={(o) => o.id}
      columnOf={(o) => o.status}
      nameOf={(o) => `order ${o.id}`}
      renderCard={(o) => (
        <>
          <b className="tabular-nums">{o.id}</b>
          <span>{o.prop}</span>
          <span>{o.waits ? `${o.state} · ${o.why}` : `${o.with} · ${o.state}`}</span>
        </>
      )}
      onMove={(o, to) => {
        const move = (why?: string) => setItems((all) => all.map((x) => (x.id === o.id ? { ...x, status: to, ...(why ? { waits: to === 'hold' ? 'Hold' : 'Doc Req', why, state: 'Waiting 0m' } : {}) } : x)))
        if (to !== 'docreq' && to !== 'hold') return move()
        return { ask: (close) => <Reason onCancel={close} onSend={move} /> }
      }}
    />
  )
}

function Reason({ onCancel, onSend }: { onCancel: () => void; onSend: (why: string) => void }) {
  const [why, setWhy] = useState('')
  return (
    <>
      <Textarea label="What is it waiting for?" placeholder="What is it waiting for?" rows={2} value={why} onChange={(e) => setWhy(e.target.value)} />
      <span className="flex flex-wrap gap-2">
        <Btn size="sm" disabled={!why.trim()} why="Say what it is waiting for." onClick={() => onSend(why.trim())}>
          Move to waiting
        </Btn>
        <Btn size="sm" variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
      </span>
    </>
  )
}

export function OrderLists() {
  const [view, setView] = useState('open')
  const [peek, setPeek] = useState(false)
  const paused = useOrders().find((o) => standingOf(o) === 'paused')
  return (
    <Section id="orderlists" n="19" title="Orders list, board and overview parts" intro="Waiting has its own view, tint, lane and tile, so an order that is stuck on someone else never reads as late work.">
      <div className="flex flex-wrap items-center gap-2">
        <QuickViews
          views={[
            { key: 'open', label: 'Open', count: 24 },
            { key: 'late', label: 'Late', count: 3, urgent: true },
            { key: 'waiting', label: 'Waiting', count: 3, tone: 'waiting' },
          ]}
          active={view}
          onPick={setView}
        />
        {paused ? (
          <Btn size="sm" variant="outline" onClick={() => setPeek(true)}>
            Peek at a waiting order
          </Btn>
        ) : null}
      </div>
      <span className="gal-label">Row tones: late and waiting</span>
      <DataTable noun="orders" min={640} mobile="cards" cols={COLS} rows={SAMPLE.map(rowOf)} emptyText="No orders match." />
      <span className="gal-label">Waiting on someone, grouped by status</span>
      <Card>
        <CardHead title="Waiting on someone" />
        <DataTable noun="waiting orders" min={640} frame={false} paged={false} mobile="cards" cols={COLS} rows={SAMPLE.filter((o) => o.waits).map(rowOf)} groupBy={(r) => SAMPLE.find((o) => o.id === r.id)?.waits ?? ''} emptyText="Nothing is waiting on anyone." />
      </Card>
      <span className="gal-label">Board in lanes: drop a card on a waiting column and it asks why, in place</span>
      <Board />
      <span className="gal-label">Overview: the Waiting tile, and where the work is</span>
      <Kpis>
        <Kpi title="Past due" icon="alert" value={3} tone="bad" detail="owed an explanation" />
        <Kpi title="Waiting" icon="pause" value={3} tone="warn" detail="oldest 2d · 1 follow-up overdue" />
        <Kpi title="Open" icon="list" value={24} detail="5 delivered" />
      </Kpis>
      <Card>
        <CardHead title="Where the work is" />
        <StageTiles tiles={stageSummary(DESK, [{ id: 'typing', name: 'Typing' }], wallNow())} />
      </Card>
      {peek ? <OrderPeek order={paused} onClose={() => setPeek(false)} onOpen={() => setPeek(false)} waiting={{ reason: 'Deed book 412 page 88 cannot be read.', followUp: 'Tomorrow, 08/04' }} /> : null}
    </Section>
  )
}
