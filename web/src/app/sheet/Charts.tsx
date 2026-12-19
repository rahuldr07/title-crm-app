import { useState } from 'react'
import { AssignTree, type TreePerson, type TreeStage } from '@/shared/ui/AssignTree'
import { BarGrid, BarRow, Meter, Split } from '@/shared/ui/Bar'
import { BarList, ColumnChart, Legend, StackBar } from '@/shared/ui/BarCharts'
import { BestPerformer } from '@/shared/ui/BestPerformer'
import { LineChart } from '@/shared/ui/Chart'
import { DeliveryColumns } from '@/shared/ui/DeliveryColumns'
import { Col, Narrow, Section } from './Frame'
import { LONG } from './seed'

const COLS = '7rem minmax(0,1fr) auto'
const MONTHS = ['Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov']
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const IN = [18, 24, 21, 30, 26, 9, 0]
const OUT = [15, 22, 25, 27, 29, 12, 0]
const LATE = [0, 2, 0, 5, 1, 0, 0]
const DAYS = Array.from({ length: 14 }, (_, i) => ({ day: new Date(2026, 6, 21 + i), total: IN[i % 7] ?? 0, late: LATE[i % 7] ?? 0 }))

const TREE_PEOPLE = new Map<string, TreePerson>([
  ['a', { id: 'a', name: 'Asha Rao', level: 'Level 2', load: 10, target: 12 }],
  ['v', { id: 'v', name: LONG.name, level: null, load: 13, target: 12 }],
])
const TREE: TreeStage[] = [
  { key: '1', number: 'ORD-4821', client: 'First American', product: 'Two Owner Search', tier: 'rush', deptKey: 's', dept: 'Search', deptOrder: 1, personId: 'a', when: <span>Given out by Harry 9:42 IST</span>, reason: LONG.fact, steps: ['Department: Search — 4 people', 'Level covers Two Owner Search — 3 left', 'Available on the day — 2 left', 'Under target — 2 left', 'Picked: most room 5 of 20'] },
  { key: '2', number: 'ORD-4833', client: 'Old Republic', product: 'Current Owner', tier: 'standard', deptKey: 's', dept: 'Search', deptOrder: 1, personId: 'v', when: <span>Automatic 9:40 IST</span>, reason: null, steps: [] },
]

function TreeSample() {
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set(['p:s:a']))
  const toggle = (key: string) =>
    setToggled((was) => {
      const next = new Set(was)
      if (!next.delete(key)) next.add(key)
      return next
    })
  return <AssignTree label="Who was given what" stages={TREE} people={TREE_PEOPLE} toggled={toggled} onToggle={toggle} />
}

const STACK = [
  { name: 'Search', tone: 'blue', value: 310, text: '5 h 10 min' },
  { name: 'Search QC', tone: 'violet', value: 110, text: '1 h 50 min' },
  { name: 'Typing', tone: 'teal', value: 380, text: '6 h 20 min' },
  { name: 'Typing QC', tone: 'pink', value: 100, text: '1 h 40 min' },
  { name: 'Ready to send', tone: 'green', value: 40, text: '40 min' },
  { name: 'Waiting on someone', tone: 'rest', value: 240, text: '4 h' },
] as const

export function Charts() {
  return (
    <Section id="charts" n="16" title="Charts" intro="Bars and lines drawn to scale, each with its numbers printed. A zero, a value over its maximum and a chart with nothing in it all keep their labels.">
      <div className="gal-g2 items-start">
        <Col label="Meter and bar row: plain and each tone, against a budget, carried and added, and a split">
          <BarRow cols={COLS} label="Uma Sankar" value={6} max={19} right="6 / 19" />
          <BarRow cols={COLS} label="JP Ramesh" value={12} max={19} tone="ok" right="12 / 19" title="12 of a 19 target, on pace" />
          <BarRow cols={COLS} label="Pavan Kumar" value={16} max={19} tone="warn" right="16 / 19" />
          <BarRow cols={COLS} label="Damodaran M" value={34} max={34} tone="bad" right="34 / 34" />
          <BarRow cols={COLS} label="Search median" value={8.9} max={10.8} budget={{ value: 10.8, max: 10.8 }} right="8.9h of 10.8h" />
          <BarRow cols={COLS} label="Gowthami" value={9} max={12} split={{ carried: 3, added: 6 }} right="9 of 12" />
          <BarRow cols={COLS} label="Meena V" value={14} max={12} tone="bad" split={{ carried: 5, added: 9 }} right="14 of 12" />
          <BarGrid cols={COLS}>
            <span>Loan repaid</span>
            <Meter value={18000} max={60000} />
            <span className="font-mono tabular-nums">30%</span>
          </BarGrid>
          <BarGrid cols={COLS}>
            <span>On time</span>
            <Split pct={82} label="82% on time, 18% late" />
            <span className="font-mono tabular-nums">82%</span>
          </BarGrid>
        </Col>
        <Col label="Bar list: two segments and a mark, over its maximum, and nothing">
          <Legend items={[{ name: 'Carried in from yesterday', tone: 'carry' }, { name: 'Given out today', tone: 'accent' }, { name: 'Team average', tone: 'mark' }]} />
          <BarList
            label="Today's load"
            max={12}
            rows={[
              { id: 'a', label: 'Gowthami', sub: 'Search', segs: [{ tone: 'carry', value: 3 }, { tone: 'accent', value: 6 }], mark: 7, value: '9 of 12', valueSub: '3 carried' },
              { id: 'b', label: 'Meena V', sub: 'Typing', segs: [{ tone: 'carry', value: 5 }, { tone: 'accent', value: 9 }], mark: 7, value: '14 of 12', valueSub: 'over target' },
              { id: 'c', label: 'Ashok S', segs: [{ tone: 'accent', value: 2 }, { tone: 'rest', value: 4 }], value: '2 of 6' },
              { id: 'd', label: 'Nobody yet', segs: [{ tone: 'accent', value: NaN }], value: '0' },
            ]}
          />
        </Col>
        <Col label="Columns: two series">
          <ColumnChart label="Orders in and out" series={[{ name: 'Received', tone: 'blue' }, { name: 'Sent to the client', tone: 'green' }]} groups={WEEK.map((x, i) => ({ x, values: [IN[i] ?? 0, OUT[i] ?? 0] }))} />
        </Col>
        <Col label="Columns: one series over twelve months, with its own format">
          <ColumnChart label="Orders delivered by month" series={[{ name: 'Delivered', tone: 'accent' }]} groups={MONTHS.map((x, i) => ({ x, values: [820 + ((i * 370) % 910)] }))} format={(v) => `${(v / 1000).toFixed(1)}k`} />
        </Col>
        <Col label="Columns: short, and all zero">
          <ColumnChart short label="Orders finished, last 4 weeks" series={[{ name: 'Finished', tone: 'accent' }]} groups={['27 Oct', '3 Nov', '10 Nov', '17 Nov'].map((x) => ({ x, values: [0] }))} />
        </Col>
        <Col label="Line chart">
          <LineChart
            label="Marks you lost in checks, by week"
            points={[2, 4, 1, 0, 3, 1].map((value, i) => ({ tick: `Week ${i + 1}`, value, heading: `Week ${i + 1}`, text: `${value} marks lost` }))}
            max={4}
            xLabel="Week"
            yLabel="Marks lost"
          />
        </Col>
      </div>
      <Col label="Stack bar, with its key">
        <StackBar label="Average order" parts={STACK} />
      </Col>
      <DeliveryColumns title="Delivered by day" days={DAYS} />
      <Col label="Best performer of the month, from the seed deliveries">
        <Narrow>
          <BestPerformer />
        </Narrow>
      </Col>
      <Col label="Assignment tree: department, person, orders">
        <TreeSample />
      </Col>
      <Col label="Long text in a 20rem box">
        <div className="gal-row items-start">
          <Narrow>
            <Legend items={[{ name: LONG.name, tone: 'accent' }, { name: LONG.fact, tone: 'mark' }]} />
            <BarList label="Long load" max={12} rows={[{ id: 'l', label: LONG.name, sub: LONG.fact, segs: [{ tone: 'carry', value: 3 }, { tone: 'accent', value: 6 }], mark: 7, value: '9 of 12', valueSub: LONG.act }]} />
          </Narrow>
          <Narrow>
            <ColumnChart label={LONG.name} series={[{ name: LONG.name, tone: 'blue' }, { name: LONG.act, tone: 'green' }]} groups={MONTHS.map((x, i) => ({ x: `${x} 2026`, values: [1200000 + i * 99999, 800000 - i * 50000] }))} />
          </Narrow>
          <Narrow>
            <StackBar label={LONG.name} parts={[{ name: LONG.name, tone: 'blue', value: 310, text: LONG.act }, { name: LONG.fact, tone: 'rest', value: 20, text: '4 h' }]} />
          </Narrow>
        </div>
      </Col>
    </Section>
  )
}
