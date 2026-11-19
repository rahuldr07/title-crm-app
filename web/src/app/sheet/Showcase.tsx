import { useState, type ReactNode } from 'react'
import { ASSIGN_STAGES } from '@/data/org'
import { useStageName } from '@/domain/company/naming'
import { targetState } from '@/domain/orders/dayLoad'
import { useOrders } from '@/domain/orders/orders'
import { findPerson, useStaff, whoName } from '@/domain/people/roster'
import { fmtDate, fmtDT, iso, TZ } from '@/shared/lib/format'
import { ActivityFeed, Composer, type FeedEntry } from '@/shared/ui/ActivityFeed'
import { Avatar, Owners } from '@/shared/ui/Avatar'
import { Empty } from '@/shared/ui/Banner'
import { BarRow } from '@/shared/ui/Bar'
import { BarList, ColumnChart, Legend, StackBar } from '@/shared/ui/BarCharts'
import { Btn } from '@/shared/ui/Button'
import { Chip, Status } from '@/shared/ui/Chip'
import { PunchClock } from '@/shared/ui/clock/PunchClock'
import { DataTable } from '@/shared/ui/DataTable'
import { DecideButtons, whyNot } from '@/shared/ui/DecideButtons'
import { Glyph } from '@/shared/ui/IntentIcon'
import { KeyValues, Timeline } from '@/shared/ui/DetailList'
import { Paper, PaperHead } from '@/shared/ui/Paper'
import { ApprovalCard, DecidedRow, RequestCard, type RequestStatus } from '@/shared/ui/RequestCard'
import { SettingsLayout, SettingsSection, type SettingsGroup } from '@/shared/ui/SettingsLayout'
import { Steps, type Step, type StepState } from '@/shared/ui/Steps'
import { Track, type TrackState } from '@/shared/ui/Track'
import { WorkingCard } from '@/shared/ui/WorkingCard'
import { Col, Row, Section } from './Frame'

const short = (d: Date) => `${fmtDT(d).replace(/\/\d{4}/, '')} ${TZ}`

export function People() {
  const staff = useStaff()
  const orders = useOrders()
  const stageName = useStageName()
  const order = orders.find((o) => !o.done && ASSIGN_STAGES.every((s) => o.a[s])) ?? orders[0]
  const owners = (o: typeof order, conflict = false) =>
    ASSIGN_STAGES.map((s) => {
      const id = o?.a[s]
      return { name: id ? whoName(id) : null, conflict: conflict && !!findPerson(staff, id)?.conflict && (s === 'Typing' || s === 'Typing QC'), title: `${stageName(s)}: ${id ? whoName(id) : 'nobody yet'}` }
    })
  const loaded = staff.map((p) => ({ p, ...targetState(p, orders) })).filter((x) => x.p.active)
  const atTarget = loaded.find((x) => x.atTarget)
  const leave = staff.find((p) => p.avail === 'leave')
  const name = atTarget?.p.n ?? staff[0]?.n ?? ''
  return (
    <Section id="people" n="14" title="People" intro="Initials on a navy tint. The stage owners strip shows who holds each stage, in order.">
      <Row>
        <Avatar small name={name} />
        <Avatar name={name} />
        <Avatar small name={null} />
      </Row>
      <Col label={`Stage owners, ${stageName('Search')} → ${stageName('RTS')}`}>
        <Row>
          <Owners stages={owners(order)} />
          <Owners stages={owners(orders.find((o) => !o.done && ASSIGN_STAGES.some((s) => !o.a[s])))} />
        </Row>
      </Col>
      <div>
        {atTarget ? (
          <div className="gal-lr">
            <Avatar name={atTarget.p.n} />
            <div>
              <b>{atTarget.p.n}</b>
              <span>
                {atTarget.p.dep.join(', ')} · {atTarget.done} of {atTarget.target} today
              </span>
            </div>
            <Chip kind="r">At target</Chip>
          </div>
        ) : null}
        {leave ? (
          <div className="gal-lr">
            <Avatar name={leave.n} />
            <div>
              <b>{leave.n}</b>
              <span>{leave.dep.join(', ')} · On leave today</span>
            </div>
            <Chip kind="d">On leave</Chip>
          </div>
        ) : null}
      </div>
    </Section>
  )
}

function Charts() {
  const [on, setOn] = useState(true)
  const [done, setDone] = useState(0)
  return (
    <>
      <div className="gal-g2">
        <Col label="Bar list · today's load against the daily target">
          <Legend items={[{ name: 'Carried in from yesterday', tone: 'carry' }, { name: 'Given out today', tone: 'accent' }, { name: 'Team average', tone: 'mark' }]} />
          <BarList
            label="Today's load"
            max={12}
            rows={[
              { id: 'a', label: 'Gowthami', sub: 'Search', segs: [{ tone: 'carry', value: 3 }, { tone: 'accent', value: 6 }], mark: 7, value: '9 of 12', valueSub: '3 carried' },
              { id: 'b', label: 'Meena V', sub: 'Typing', segs: [{ tone: 'carry', value: 5 }, { tone: 'accent', value: 9 }], mark: 7, value: '14 of 12', valueSub: 'over target' },
              { id: 'c', label: 'A person with a long name that wraps', segs: [{ tone: 'accent', value: 2 }, { tone: 'rest', value: 4 }], value: '2 of 6' },
              { id: 'd', label: 'Nobody yet', segs: [{ tone: 'accent', value: NaN }], value: '0' },
            ]}
          />
        </Col>
        <Col label="Columns · two series, and the short one with nothing in it">
          <ColumnChart
            label="Orders in and out"
            series={[{ name: 'Received', tone: 'blue' }, { name: 'Sent to the client', tone: 'green' }]}
            groups={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x, i) => ({ x, values: [[18, 24, 21, 30, 26, 9, 0][i]!, [15, 22, 25, 27, 29, 12, 0][i]!] }))}
          />
          <ColumnChart short label="Orders finished, last 4 weeks" series={[{ name: 'Finished', tone: 'accent' }]} groups={['27 Oct', '3 Nov', '10 Nov', '17 Nov'].map((x) => ({ x, values: [0] }))} />
        </Col>
      </div>
      <StackBar
        label="Average order"
        parts={[
          { name: 'Search', tone: 'blue', value: 310, text: '5 h 10 min' },
          { name: 'Search QC', tone: 'violet', value: 110, text: '1 h 50 min' },
          { name: 'Typing', tone: 'teal', value: 380, text: '6 h 20 min' },
          { name: 'Typing QC', tone: 'pink', value: 100, text: '1 h 40 min' },
          { name: 'Ready to send', tone: 'green', value: 40, text: '40 min' },
          { name: 'Waiting on someone', tone: 'rest', value: 240, text: '4 h' },
        ]}
      />
      <PunchClock
        status={on ? { kind: 'v', label: 'Checked in' } : { kind: 'n', label: 'Checked out' }}
        shift="Wed 18 Nov shift"
        figure={on ? '6:10' : '8:27'}
        unit="worked tonight"
        zone="IST"
        facts={[['In', '8:04 PM'], ['Breaks', '0:22 of 0:30'], ['Out', on ? '—' : '2:15 AM']]}
        actions={<Btn size="lg" onClick={() => setOn(!on)}>{on ? 'Check out' : 'Check in again'}</Btn>}
      />
      <WorkingCard
        label="Working now"
        stage={<Status code="Typing" />}
        state={<Chip kind="v">Working</Chip>}
        due={{ label: 'Due to the client', value: 'in 2 h 40 min', lines: ['Wed 18 Nov, 4:00 PM ET', 'Thu 19 Nov, 2:30 AM IST'] }}
        actions={
          <>
            <Btn variant="outline">Pause</Btn>
            <Btn onClick={() => setDone(done + 1)}>Finish typing</Btn>
            <span>Finished {done} times: a double-click counts once.</span>
          </>
        }
      >
        <h3 className="tf-heading">1418 Sycamore Hollow Road, Unit 12B</h3>
        <p>Bucks County · Meridian Lending · Full search</p>
      </WorkingCard>
    </>
  )
}

export function Progress() {
  const staff = useStaff()
  const orders = useOrders()
  const stageName = useStageName()
  const order = orders.find((o) => !o.done && ASSIGN_STAGES.every((s) => o.a[s])) ?? orders[0]
  const steps = ASSIGN_STAGES.map((s, i, all) => {
    const now = all.findIndex((x) => x === 'Typing')
    const id = order?.a[s]
    const state: TrackState = !id ? 'blocked' : i < now ? 'done' : i === now ? 'now' : 'todo'
    return { label: stageName(s), state, meta: id ? whoName(id) : 'Unassigned' }
  })
  const loads = staff
    .filter((p) => p.active)
    .map((p) => ({ p, ...targetState(p, orders) }))
    .filter((x) => x.target > 0)
    .sort((a, b) => b.done / b.target - a.done / a.target)
    .slice(0, 4)
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(2026, 7, 3 - (6 - i))
    const sent = orders.filter((o) => o.sentAt && iso(o.sentAt) === iso(day))
    return { label: fmtDate(day).slice(0, 5), n: sent.length, late: sent.filter((o) => o.sentAt && o.sentAt > o.due).length }
  })
  const peak = Math.max(1, ...days.map((d) => d.n))
  const first = orders[0]
  return (
    <Section id="progress" n="15" title="Progress, history and charts" intro="Where an order is, how full a person is, what happened when. Charts are bars and lines drawn to scale.">
      <Track label="Stage track" steps={steps} />
      <div className="gal-g2">
        <div className="gal-bars">
          {loads.map(({ p, done, target }) => (
            <BarRow key={p.id} cols="7rem minmax(0,1fr) auto" labelClass="gal-semi" label={p.n} value={done} max={target} tone={done >= target ? 'bad' : done / target > 0.75 ? 'warn' : undefined} right={`${done} / ${target}`} />
          ))}
          <BarRow cols="7rem minmax(0,1fr) auto" labelClass="gal-semi" label="Search median" value={8.9} max={10.8} budget={{ value: 10.8, max: 10.8 }} right="8.9h of 10.8h" />
        </div>
        <Col label="Delivered per day · rose = late">
          <div className="gal-cols">
            {days.map((d) => (
              <div key={d.label}>
                <b>{d.n}</b>
                <i className={d.late ? 'gal-late' : undefined} style={{ height: `${(d.n / peak) * 6}rem` }} />
                <span>{d.label}</span>
              </div>
            ))}
          </div>
        </Col>
      </div>
      <Charts />
      {first ? (
        <Timeline
          entries={[
            { id: 'recv', when: short(first.recv), who: 'Order received', what: `${first.cl} · ${first.pr}` },
            { id: 'due', when: short(first.due), who: 'Due', what: 'The promise to the client' },
          ]}
        />
      ) : null}
    </Section>
  )
}

const STEPS = [
  { id: 'count', title: 'Count the work', text: 'Every order delivered in October is counted.', act: 'Count' },
  { id: 'review', title: 'Review the drafts', text: 'Each client has one draft. Open one to see every line before it is issued.', act: 'Mark reviewed', keep: true, body: <Row><Btn size="sm" variant="outline">Open a draft</Btn></Row> },
  { id: 'issue', title: 'Issue the invoices', tag: '3 to do', text: 'An invoice gets its number when it is issued. After that a change is a credit note.', act: 'Issue all 3', body: <Chip kind="r">Meridian Lending has no billing address</Chip> },
  { id: 'send', title: 'Send to the clients', text: 'Nothing to send until an invoice is issued.', act: 'Send', body: 'Shown only while this step is now.' },
]

const stepState = (i: number, at: number): StepState => (i < at ? 'done' : i === at ? 'now' : 'todo')

const SETTINGS: readonly SettingsGroup[] = [
  { label: 'Company', items: [{ id: 'profile', label: 'Company profile' }, { id: 'hours', label: 'Working hours and holidays' }] },
  { label: 'People', items: [{ id: 'roles', label: 'Roles and what each may do' }, { id: 'leave', label: 'Leave policy and kinds' }] },
]

const WAITING: RequestStatus = { kind: 'r', label: 'Waiting' }

const FEED: FeedEntry[] = [
  { id: 'f1', who: 'Gowthami', text: 'added a note', quote: 'The 2019 mortgage has no release on record. Asked the county for the book and page.', when: 'Today, 9:14 PM IST', kind: 'note', action: <Btn size="sm" variant="ghost">Edit</Btn> },
  { id: 'f2', who: null, text: 'moved the order from Search to Search QC', when: 'Today, 8:40 PM IST', kind: 'move' },
  { id: 'f3', who: 'Gowthami', text: 'asked for a charge: Online access, Landex', when: 'Today, 8:02 PM IST', kind: 'charge' },
]

function Requests() {
  const [done, setDone] = useState<ReactNode>(null)
  const [said, setSaid] = useState<FeedEntry[]>([])
  const fact = 'Mon 23 – Fri 27 Nov · 5 days'
  return (
    <>
      <Col label="My requests: waiting with Withdraw, and decided">
        <RequestCard kind="Casual leave" status={WAITING} fact="Tue 24 – Thu 26 Nov · 3 days · with JP Ramesh" action={<Btn size="sm" variant="outline">Withdraw</Btn>} />
        <RequestCard kind="Punch correction" status={{ kind: 'v', label: 'Approved' }} fact="Mon 16 Nov · check-out added at 5:02 AM IST" />
      </Col>
      <Col label="Approvals: to decide, the viewer's own, and decided">
        {done ?? (
          <ApprovalCard
            who="Sathya Moorthy"
            kind="Search · Casual leave"
            status={{ kind: 'r', label: 'Short notice' }}
            fact={fact}
            facts={[
              ['Cover', 'Search would be at 5 of 8 on 24 and 25 Nov. That is the minimum.'],
              ['Balance', '3 casual days now · 2 days beyond it are unpaid, taken from the December payslip'],
              ['Notice', 'Asked 5 days ahead. The policy asks for 7.'],
            ]}
            note={{ from: 'Sathya', text: 'Family function in Madurai.' }}
            actions={
              <DecideButtons
                can
                why=""
                busy={false}
                noun="leave"
                rec="Sathya Moorthy"
                inline
                onSettled={() => {}}
                onDecide={(d, why) => {
                  setDone(
                    <DecidedRow outcome={d === 'approved' ? 'approved' : 'declined'}>
                      <b>Sathya Moorthy</b> · Casual leave · {fact}
                      {why ? ` · “${why}”` : null}
                    </DecidedRow>,
                  )
                  return Promise.resolve(null)
                }}
              />
            }
          />
        )}
        <ApprovalCard who="Ashok S" kind="Typing lead · Earned leave" fact="Fri 4 Dec · 1 day" facts={[['Cover', 'Typing stays at 6 of 7. Nobody else is off.']]} own={whyNot(true)} actions={<Btn size="sm">Approve</Btn>} />
        <DecidedRow outcome="declined">
          <b>Pavan Kumar</b> · Overtime · Tue 17 Nov · 2 hours · “Not asked for in advance”
        </DecidedRow>
      </Col>
      <Col label="Activity: a note with a quote, a system entry, a charge, the composer and the empty line">
        <Composer
          label="Add a note"
          placeholder="Add a note. Everyone on this order sees it."
          send="Add note"
          onSend={(text) => {
            setSaid((list) => [{ id: `s${list.length}`, who: 'You', text: 'added a note', quote: text, when: 'Just now', kind: 'note' }, ...list])
            return Promise.resolve(null)
          }}
        />
        <ActivityFeed label="Activity on this order" entries={[...said, ...FEED]} empty="Nothing of this kind on the order yet." />
        <ActivityFeed label="Charges on this order" entries={[]} empty="Nothing of this kind on the order yet." />
      </Col>
    </>
  )
}

export function Pages() {
  const [current, setCurrent] = useState('leave')
  const [at, setAt] = useState(2)
  const steps: Step[] = STEPS.map(({ act, ...s }, i) => ({ ...s, state: stepState(i, at), action: <Btn size="sm" onClick={() => setAt(i + 1)}>{act}</Btn>, undo: <Btn size="sm" variant="ghost" onClick={() => setAt(i)}>Undo</Btn> }))
  const label = SETTINGS.flatMap((g) => g.items).find((it) => it.id === current)?.label ?? ''
  return (
    <Section id="pages" n="16" title="Checklist, settings and paper" intro="The monthly checklist, the one Settings page and the printed document.">
      <Steps label="Billing for October" steps={steps} />
      <SettingsLayout groups={SETTINGS} current={current} onPick={setCurrent}>
        <SettingsSection title={label} sub="The limits a request is checked against." actions={<Btn size="sm" variant="outline">Add a kind</Btn>}>
          <KeyValues rows={[['Notice normally expected', '3 days'], ['Longest single request', '10 days']]} />
        </SettingsSection>
      </SettingsLayout>
      <Paper mark="DRAFT">
        <PaperHead aside={<b className="text-page">₹21,552</b>}>
          <b>Keystone Abstract</b>
          <p>Payslip for October 2026 · not approved yet</p>
        </PaperHead>
        <KeyValues rows={[['Name', 'Sathya Moorthy'], ['Department', 'Search'], ['Working days', '22']]} />
      </Paper>
      <Requests />
    </Section>
  )
}

export function States() {
  return (
    <Section id="states" n="17" title="Empty, loading, not found" intro="Every list and page has all three, written for that screen.">
      <div className="gal-g2">
        <Empty icon={<Glyph><path d="M2 9h3.5l1 2h3l1-2H14M3.5 3.5h9L14 9v3.5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V9Z" /></Glyph>} title="Your queue is clear">
          Everything assigned to you today is done. New work appears here the moment it is assigned to you.
        </Empty>
        <Empty icon={<Glyph><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></Glyph>} title="No orders match" action={<Btn size="sm" variant="outline">Clear filters</Btn>}>
          Nothing is past due for MGR in Search. Clear the filters to see all 24.
        </Empty>
      </div>
      <DataTable noun="orders" min={600} cols={[{ l: 'Order', w: 140 }, { l: 'County', f: 1 }, { l: 'Status', w: 120 }]} rows={[]} loading emptyText="No orders match." />
      <Empty icon={<Glyph><path d="M4 2h5l3 3v9H4ZM9 2v3h3" /></Glyph>} title="That order is not here" action={<Btn size="sm">Back to orders</Btn>}>
        It may have been removed, or the link may be out of date.
      </Empty>
    </Section>
  )
}
