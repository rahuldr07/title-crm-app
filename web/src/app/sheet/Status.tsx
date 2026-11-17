import { useState } from 'react'
import { statusColour, useStatuses } from '@/domain/company/statuses'
import { orderState } from '@/domain/orders/orderState'
import { useOrders } from '@/domain/orders/orders'
import { now } from '@/shared/lib/clock'
import { fmtTime, hrs, TZ, TZ2, toIst } from '@/shared/lib/format'
import { Assumption, Banner, Refusal } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Chip, Due, Status } from '@/shared/ui/Chip'
import { Hero, Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead } from '@/shared/ui/PageHead'
import { Tabs } from '@/shared/ui/Tabs'
import { Col, Row, Section } from './Frame'

export function StatusTime() {
  const statuses = useStatuses()
  const at = now()
  return (
    <Section id="status" n="06" title="Status, due and time" intro="The production seat reads these all day, so they must be readable at a glance and correct without colour.">
      <span className="gal-label">Order status</span>
      <Row>
        {statuses.map(([code]) => (
          <Status key={code} code={code} />
        ))}
      </Row>
      <span className="gal-label">Due, by standing</span>
      <div className="gal-g3">
        <Due at={hrs(-6)} zone={TZ} />
        <Due at={hrs(2)} zone={TZ} />
        <Due at={hrs(24)} zone={TZ} />
        <Due at={hrs(9)} standing="paused" zone={TZ} />
        <Due at={hrs(-40)} sent={hrs(-41)} zone={TZ} />
        <Due at={hrs(-10)} standing="canceled" zone={TZ} />
      </div>
      <span className="gal-label">Zone clock and badges</span>
      <Row>
        <span className="tf-zone">
          {fmtTime(at)} {TZ} · {fmtTime(toIst(at))} {TZ2}
        </span>
        <Chip kind="v">Paid</Chip>
        <Chip kind="r">Part paid</Chip>
        <Chip kind="d">Overdue</Chip>
        <Chip kind="b">Never checked</Chip>
        <Chip kind="n" plain>
          Open
        </Chip>
      </Row>
    </Section>
  )
}

export function Kpis7() {
  const orders = useOrders()
  const [on, setOn] = useState(true)
  const open = orders.filter((o) => !o.done)
  const count = (s: string) => open.filter((o) => orderState(o) === s).length
  const late = count('late')
  const soon = count('soon')
  return (
    <Section id="kpi" n="07" title="KPI tiles and the hero band" intro="A tile is a number that leads somewhere. The hero band says the one thing to do first." bare>
      <Hero
        eyebrow={`Right now · ${fmtTime(now())} ${TZ}`}
        title={`${late} orders are past due, and ${soon} land within 4 hours.`}
        text="The first one to open is the oldest past due. Nobody may have picked up its search."
      />
      <Kpis>
        <Kpi title="Past due" icon="▲" value={late} tone="bad" detail="client already owed an explanation" />
        <Kpi title="Due within 4h" icon="◷" value={soon} tone="warn" detail="filtering the list below" pressed={on} onClick={() => setOn(!on)} hint="Filter to orders due within 4 hours" />
        <Kpi title="Open orders" icon="☰" value={open.length} detail={`${orders.length - open.length} delivered`} />
        <Kpi title="On track" value={count('open')} tone="ok" detail="no action needed today" />
      </Kpis>
    </Section>
  )
}

function StripCase() {
  const [on, setOn] = useState(false)
  return (
    <Kpis strip>
      <Kpi title="Past due" icon="alert" value={3} tone="bad" cap={statusColour('search')} detail="owed an explanation" />
      <Kpi title="Due in 4h" icon="clock" value={7} cap={statusColour('typing')} pressed={on} onClick={() => setOn(!on)} hint="Filter to orders due within 4 hours" detail="click to filter" />
      <Kpi title="Open orders" icon="list" value={24} detail="5 delivered" />
      <Kpi title="On track" icon="check" value={14} cap={statusColour('sent')} detail="no action today" />
      <Kpi title="Delivered" icon="inbox" value={5} detail="this week" />
    </Kpis>
  )
}

export function Bands() {
  const [tab, setTab] = useState('Open')
  return (
    <Section id="bands" n="07b" title="Page band" intro="The navy header a page opts into. Title only draws no empty strip; actions, a figure strip and tabs are slots." bare>
      <div className="gal-shell">
        <PageHead band title="Title only" />
      </div>
      <div className="gal-shell">
        <PageHead
          band
          eyebrow="Orders"
          title="Open orders"
          sub="Everything not yet delivered."
          parent={{ to: '/gallery', label: 'Back' }}
          actions={
            <>
              <Btn variant="outline">Export</Btn>
              <Btn>New order</Btn>
            </>
          }
          figures={
            <Kpis strip>
              <Kpi title="Past due" value={3} tone="bad" onClick={() => undefined} hint="Filter to past due orders" />
              <Kpi title="Open orders" value={24} />
            </Kpis>
          }
        />
      </div>
      <div className="gal-shell">
        <PageHead
          band
          title="Figure strip"
          sub="Five tiles: a stage colour cap, a bad tile, a clickable tile. Swipes below 640 px."
          figures={<StripCase />}
        />
      </div>
      <div className="gal-shell">
        <PageHead
          band
          title="Order 4821"
          sub="Searching"
          actions={<Btn variant="outline">Print</Btn>}
          tabs={<Tabs tabs={[['Open', 3], 'Done']} value={tab} onChange={setTab} />}
        />
      </div>
    </Section>
  )
}

export function Messages() {
  return (
    <Section id="messages" n="08" title="Messages: alerts, refusals, assumptions" intro="Explain, don't hide. Every message says the cause and the fix.">
      <Col>
        <Banner tone="danger" title="This order cannot be delivered on time">
          The stages still to run need 10.8h of work and the deadline passed 6h ago. Tell the client now, or move it to someone who can compress the remaining stages.
        </Banner>
        <Banner tone="warning" title="Behind its internal checkpoint" action={<Btn variant="outline" size="sm">Open the plan</Btn>}>
          Still deliverable: 2h left against 1.6h of remaining work, but the slack is being spent.
        </Banner>
        <Banner tone="info" title="Clock paused">
          Waiting on client. Time waiting on the client is not counted against the promise.
        </Banner>
        <Banner tone="success" title="All 4 links working as of the last check." />
        <Refusal cap="all" what="change county records" back={<Btn size="sm" variant="outline">Back to counties</Btn>} />
        <Assumption title="These are the right figures in the right shape, not portal-ready files">Check each one against the portal's current format, and with the CA, before filing.</Assumption>
      </Col>
    </Section>
  )
}
