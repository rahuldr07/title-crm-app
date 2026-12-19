import { Suspense, lazy, useState } from 'react'
import type { DeskPerson } from '@/domain/orders/desk.api'
import { stageSummary } from '@/domain/orders/desk'
import { wallNow } from '@/shared/lib/clock'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { DocDock } from '@/shared/ui/DocDock'
import { Textarea } from '@/shared/ui/Controls'
import { Timeline } from '@/shared/ui/DetailList'
import { IntakeHistory } from '@/shared/ui/IntakeHistory'
import { Kanban } from '@/shared/ui/Kanban'
import { Track } from '@/shared/ui/Track'
import { WorkControl, type WorkState } from '@/shared/ui/WorkButton'
import { StageTiles } from '@/shared/ui/WorkDesk'
import type { DocSet, Target } from '@/shared/lib/docView'
import { Col, Section } from './Frame'

const DocViewer = lazy(() => import('@/shared/ui/DocViewer'))

const DOCS: DocSet = {
  files: [{ href: '#', name: 'cover-letter.docx' }],
  docs: [
    {
      id: 'f',
      tab: 'Order form',
      tag: 'Form',
      kind: 'form',
      pages: [1, 2].map((n) => ({ id: `p${n}`, number: n, ratio: 0.773, image: null, thumb: null, scanned: n === 2, lines: [{ t: n === 1 ? 'Parcel / Tax ID 07-032.20-118' : 'Seller Harold Finch', b: [0.08, 0.2, 0.92, 0.235] as const }] })),
      text: [],
      download: null,
      note: null,
    },
    { id: 'email', tab: 'Email', tag: 'Email', kind: 'email', pages: [], text: ['Good morning,', 'Please run a Two Owner search on the attached.'], download: null, note: null },
  ],
}

const SPOTS: Target[] = [
  { key: 'parcel', label: 'Parcel no.', document: 'f', page: 1, box: [0.08, 0.2, 0.92, 0.235], line: null },
  { key: 'sellers', label: 'Sellers', document: 'f', page: 2, box: null, line: null },
  { key: 'product', label: 'Product', document: 'email', page: null, box: null, line: 1 },
]

function Docs() {
  const [lit, setLit] = useState<Target | null>(null)
  const [open, setOpen] = useState(true)
  const point = (key: string) => setLit(SPOTS.find((s) => s.key === key) ?? null)
  return (
    <div className="h-120 overflow-auto">
      <DocDock set={DOCS} target={lit} spots={SPOTS} onPoint={point} open={open} onOpen={setOpen} popOut={null}>
        <Col label="Point at a detail: a box on page 1, the whole scanned page 2, a line of the email">
          {SPOTS.map((s) => (
            <Btn key={s.key} size="sm" variant="outline" onClick={() => point(s.key)} onFocus={() => point(s.key)}>
              {s.label}
            </Btn>
          ))}
          <Btn size="sm" variant="ghost" onClick={() => setOpen(!open)}>
            Order form
          </Btn>
        </Col>
      </DocDock>
      <Suspense fallback={null}>
        <div className="h-100">
          <DocViewer set={DOCS} target={null} spots={[]} onPoint={point} />
        </div>
      </Suspense>
    </div>
  )
}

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
      canMove={(o, to) => (to === 'rts' && o.status !== 'typing' ? `Order ${o.id} has not been typed yet, so it cannot be ready to send.` : null)}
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

const noop = () => undefined

function Work() {
  const since = new Date(wallNow().getTime() - 42 * 60000)
  const [on, setOn] = useState(true)
  const state: WorkState = { working: on, since: on ? since : null, busy: false, why: null }
  const finish = (s: WorkState) => (
    <Btn size="lg" busy={s.busy}>
      Finish &amp; pass on to Search QC
    </Btn>
  )
  return (
    <div className="gal-g2">
      <Card>
        <CardHead eyebrow="Your stage" title="Search" actions={<span className="text-13">Checkpoint 2:30 PM IST</span>} />
        <CardBody>
          <WorkControl state={state} name="4192254-2" paused={!on} size="lg" display="timer" onStart={() => setOn(true)} onPause={() => setOn(false)}>
            {finish}
          </WorkControl>
        </CardBody>
      </Card>
      <Col label="Not started, off with its reason, and the small button a queue row uses">
        <WorkControl state={{ working: false, since: null, busy: false, why: null }} name="4192254-3" display="timer" size="lg" onStart={noop} onPause={noop} />
        <WorkControl state={{ working: false, since: null, busy: false, why: 'This order is not on your stage now.' }} name="4192254-4" onStart={noop} onPause={noop} />
        <WorkControl state={{ working: true, since, busy: false, why: null }} name="4192254-5" onStart={noop} onPause={noop} />
      </Col>
    </div>
  )
}

export function OrderParts() {
  const [picked, setPicked] = useState('')
  return (
    <Section id="work" n="14" title="Work: track, board, timer and history" intro="Where an order is on its way to the client, the same orders as a board, the work timer with the next step beside it, and what happened when.">
      <span className="gal-label">Stage track: done, now, to do, a holder, one line, reassign and the end</span>
      <Track
        label="Order progress"
        end="Sent"
        steps={[
          { label: 'Search', state: 'done', who: 'Sathya Moorthy', meta: 'Done · 1h 36m' },
          { label: 'Search QC', state: 'done', who: 'JP Ramesh', meta: 'Rated 4.3' },
          { label: 'Typing', state: 'now', who: 'Pavan Kumar', meta: 'Working · 42m', onPick: () => setPicked('Typing') },
          { label: 'Typing QC', state: 'todo', who: 'Damodaran M', meta: 'By 11:00 PM IST', onPick: () => setPicked('Typing QC') },
          { label: 'RTS', state: 'todo', meta: 'Nobody yet', onPick: () => setPicked('RTS') },
        ]}
      />
      <span className="gal-small" role="status">
        {picked ? `Would open the person picker for ${picked}.` : 'A stage with a caret opens the person picker.'}
      </span>
      <span className="gal-label">Circles, as on the order page's Assignments: a circle to pick who does a stage, a locked one for a held stage</span>
      <Track
        label="Order progress in circles"
        circles
        steps={[
          { label: 'Search', state: 'done', who: 'Sathya Moorthy', meta: 'Done' },
          { label: 'Typing', state: 'now', who: 'Pavan Kumar', by: '6:34 AM IST · in 3h 34m', onPick: () => setPicked('Typing') },
          { label: 'Typing QC', state: 'todo', by: '8:44 AM IST · 1h late', late: true, onPick: () => setPicked('Typing QC') },
          { label: 'RTS', state: 'todo' },
        ]}
      />
      <span className="gal-label">Blocked with nobody on it, and waiting on someone else</span>
      <Track
        label="A blocked order"
        steps={[
          { label: 'Search', state: 'done', who: 'Sathya Moorthy' },
          { label: 'Search QC', state: 'blocked', meta: 'Unassigned' },
          { label: 'Typing', state: 'todo' },
        ]}
      />
      <Track
        label="A waiting order"
        end="Sent"
        steps={[
          { label: 'Search', state: 'blocked', tone: 'waiting', who: 'Sathya Moorthy', meta: 'Waiting · Doc Req' },
          { label: 'Search QC', state: 'todo', who: 'JP Ramesh' },
          { label: 'Typing', state: 'todo', who: 'Pavan Kumar' },
        ]}
      />

      <span className="gal-label">Board in lanes: a card dropped on RTS too early is refused; one dropped on a waiting column asks why, in place</span>
      <Board />
      <Card>
        <CardHead title="Where the work is" />
        <StageTiles tiles={stageSummary(DESK, [{ id: 'typing', name: 'Typing' }], wallNow())} />
      </Card>

      <span className="gal-label">The client's documents: tabs, pages, zoom, Sharpen on a scan, the lit line and box, and the drag bar</span>
      <Docs />

      <span className="gal-label">Work control: a timer working and paused, not started, refused, and the small button a queue row uses</span>
      <Work />

      <span className="gal-label">Timeline: the dot says the kind, a note is quoted, an entry can carry its own action</span>
      <Timeline
        entries={[
          { id: 'w', kind: 'waiting', when: '08/03 10:12 AM IST', who: 'Sathya Moorthy moved it to Doc Req', what: 'Waiting on the client', quote: 'Deed book 412 page 88 cannot be read.' },
          { id: 'n', kind: 'note', when: '08/03 9:58 AM IST', who: 'Sathya Moorthy added a note', what: null, quote: 'Two parcels share this address. Searching both.', action: <LinkButton>Remove</LinkButton> },
          { id: 'c', kind: 'charge', when: '08/03 9:40 AM IST', who: 'Sathya Moorthy recorded a charge', what: 'County copy fee · company card' },
          { id: 'r', kind: 'rating', when: '08/02 6:05 PM IST', who: 'JP Ramesh rated the search 4.3', what: 'Room to improve', action: <LinkButton>Change</LinkButton> },
          { id: 'm', kind: 'move', when: '08/02 4:29 PM IST', who: 'Order received', what: 'MGR · LIEN · Standard', current: true },
        ]}
      />

      <span className="gal-label">Intake history: what happened to a mail, one line per step, a failure in red</span>
      <IntakeHistory
        from="Harbor Title"
        events={[
          { at: '2026-08-03T04:30:00Z', step: 'received', result: 'done', detail: { attachments: 2, dropped: 0 }, by: null },
          { at: '2026-08-03T04:30:03Z', step: 'read_files', result: 'failed', detail: { error: 'stopped' }, by: null },
          { at: '2026-08-03T04:41:00Z', step: 'retried', result: 'done', detail: {}, by: 'Sathya Moorthy' },
        ]}
      />
    </Section>
  )
}
