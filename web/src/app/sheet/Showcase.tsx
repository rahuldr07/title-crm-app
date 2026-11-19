import { useState } from 'react'
import { ASSIGN_STAGES } from '@/data/org'
import { useStageName } from '@/domain/company/naming'
import { useOrders } from '@/domain/orders/orders'
import { celebrationsWithin } from '@/domain/people/celebrations'
import { useStaff, whoName } from '@/domain/people/roster'
import { useCappedList } from '@/shared/hooks/useCappedList'
import { now } from '@/shared/lib/clock'
import { Avatar, Owners } from '@/shared/ui/Avatar'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { DetailList, DetailRow, KeyValues } from '@/shared/ui/DetailList'
import { Hero, Kpi, Kpis } from '@/shared/ui/Kpi'
import { Inline, Note } from '@/shared/ui/Layout'
import { List, ListItem } from '@/shared/ui/List'
import { ShowAll } from '@/shared/ui/ShowAll'
import { OpenLink, WebLink } from '@/shared/ui/WebLink'
import { TeamWishes, YourWish } from '@/shared/ui/Wishes'
import { Col, Row, Section } from './Frame'

const noop = () => undefined

const DEFECTS = ['Wrong grantor on the 2019 deed', 'Missing release', 'Parcel number transposed', 'Judgment search not run', 'Legal description cut short']

function Capped() {
  const list = useCappedList(DEFECTS, { cap: 3 })
  return (
    <Card outline>
      <List bare>
        {list.shown.map((d) => (
          <ListItem key={d} title={d} detail="Search · rated 3" />
        ))}
      </List>
      <ShowAll list={list} noun="defects" />
    </Card>
  )
}

export function Cards() {
  const [on, setOn] = useState(true)
  return (
    <Section id="cards" n="10" title="Cards and facts" intro="Figures sit in a strip with hairlines, not in boxes. A card is a tonal fill with no border and no shadow; the outline card is a hairline box for a list of rows. Facts are a label beside its value." bare>
      <Hero eyebrow="Right now · 5:30 PM ET" title="3 orders are past due, and 7 land within 4 hours." text="The first one to open is the oldest past due. Nobody may have picked up its search." actions={<Btn>Open the oldest</Btn>} />
      <Kpis label="Open work">
        <Kpi title="Past due" icon="alert" value={3} tone="bad" detail="owed an explanation" />
        <Kpi title="Due within 4h" icon="clock" value={7} tone="warn" detail="filtering the list below" pressed={on} onClick={() => setOn(!on)} hint="Filter to orders due within 4 hours" />
        <Kpi title="Open orders" icon="list" value={24} detail="5 delivered" onClick={noop} hint="Show every open order" />
        <Kpi title="On track" icon="check" value={14} tone="ok" detail="no action needed today" />
        <Kpi title="Waiting" icon="pause" value={3} detail="oldest 2d" detailTone="warn" />
      </Kpis>
      <div className="gal-g2 items-start">
        <Card padded>
          <Label>Client</Label>
          <KeyValues
            rows={[
              ['Name', 'Meridian Lending'],
              ['Terms', 'Net 30'],
              ['Site', <WebLink address="meridianlending.example" about="Meridian Lending" />],
              ['Open', <OpenLink address="meridianlending.example" label="Open Meridian Lending" />],
            ]}
          />
          <Note top={12}>A value the record does not hold is left out.</Note>
        </Card>
        <Card outline>
          <CardHead eyebrow="This year" title="Leave left" actions={<Btn size="sm" variant="outline">Apply</Btn>} />
          <CardBody>
            <DetailList rows={[['Casual', '6.5 days'], ['Sick', '5 days']]} />
            <DetailRow label="Earned" value="12 days" last />
          </CardBody>
        </Card>
        <Card collapsible defaultOpen={false}>
          <CardHead title="Property and parties" />
          <CardBody>
            <KeyValues rows={[['Address', '118 Sara Ln, Johnstown, PA 15902'], ['County', 'Cambria, PA'], ['Parcel', '58-014-212']]} />
          </CardBody>
        </Card>
        <Card collapsible>
          <CardHead title="Charges" actions={<Btn size="sm" variant="outline">Add a charge</Btn>} />
          <CardBody>
            <Inline wrap gap={12} justify="space-between">
              <span>
                <b className="block">Online access</b>
                <span className="text-13">Landex · my own money</span>
              </span>
              <Chip kind="r">Not on an invoice</Chip>
            </Inline>
          </CardBody>
        </Card>
      </div>
      <div className="gal-g2 items-start">
        <Col label="A list: rows that open something, and rows that only inform">
          <List>
            <ListItem icon="⚑" title="2 orders past due" detail="The client is already owed an explanation" right="→" onClick={noop} />
            <ListItem icon="◷" title="3 leads need following up" detail="Flagged, or gone quiet on their own" right="→" onClick={noop} />
            <ListItem title="Audit log" detail="Default 395 days, at least 90. Cleared automatically." />
          </List>
        </Col>
        <Col label="A capped list with Show all">
          <Capped />
        </Col>
      </div>
    </Section>
  )
}

export function People() {
  const staff = useStaff()
  const orders = useOrders()
  const stageName = useStageName()
  const wishes = celebrationsWithin(staff, now(), 60).slice(0, 3)
  const first = wishes[0]
  const owners = (o: (typeof orders)[number] | undefined, held: (s: string) => boolean) =>
    ASSIGN_STAGES.map((s, i) => {
      const id = held(s) ? o?.a[s] : undefined
      return { name: id ? whoName(id) : null, conflict: i === 2 && !!id, now: i === 3, title: `${stageName(s)}: ${id ? whoName(id) : 'nobody yet'}` }
    })
  const order = orders.find((o) => ASSIGN_STAGES.every((s) => o.a[s])) ?? orders[0]
  const name = staff[0]?.n ?? 'Sathya Moorthy'
  return (
    <Section id="people" n="13" title="People" intro="Initials on the accent tint, a dot for who is in, on a break or off, and the stage owners strip, which says Unassigned instead of drawing an empty circle.">
      <Row>
        <Avatar small name={name} />
        <Avatar name={name} />
        <Avatar big name={name} />
        <Avatar name={name} state="in" title={`${name}, checked in`} />
        <Avatar name={name} state="break" title={`${name}, on a break`} />
        <Avatar name={name} state="off" title={`${name}, checked out`} />
        <Avatar big name={name} state="in" />
        <Avatar name={name} conflict title={`${name} would check their own work`} />
        <Avatar name={name} onClick={noop} title={`Open ${name}`} />
        <Avatar name={null} />
      </Row>
      <Col label={`Stage owners, ${stageName('Search')} → ${stageName('RTS')}: all held with a conflict, the current stage open, and nobody`}>
        <Row>
          <Owners stages={owners(order, () => true)} />
          <Owners stages={owners(order, (s) => s !== ASSIGN_STAGES[3])} />
          <Owners stages={owners(order, () => false)} />
        </Row>
      </Col>
      <div className="gal-g2 items-start">
        <TeamWishes celebrations={wishes} title="Birthdays and anniversaries" />
        <Col label="The person's own day">{first ? <YourWish celebrations={[first]} firstName={first.person.n.split(' ')[0] ?? first.person.n} /> : null}</Col>
      </div>
    </Section>
  )
}
