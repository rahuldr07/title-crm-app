import { Icon } from '@/shared/ui/Icon'
import { useState } from 'react'
import { useStatuses } from '@/domain/company/statuses'
import { TZ, hrs } from '@/shared/lib/format'
import { Assumption, Banner, Empty, Refusal } from '@/shared/ui/Banner'
import { Btn, Pill } from '@/shared/ui/Button'
import { TierChip } from '@/shared/ui/AssignTree'
import { Chip, Due, LateChip, Status } from '@/shared/ui/Chip'
import { DataTable } from '@/shared/ui/DataTable'
import { LoadFailed } from '@/shared/ui/ErrorBoundary'
import { Fault } from '@/shared/ui/Fault'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { KeyValues } from '@/shared/ui/DetailList'
import { LinkPill } from '@/shared/ui/LinkPill'
import { EmbedHead, PageHead, SecHead, SectionHead } from '@/shared/ui/PageHead'
import { QuickViews } from '@/shared/ui/QuickViews'
import { Loading, Skeleton, SkeletonLines, SkeletonPage, SkeletonText, SkeletonValue } from '@/shared/ui/Skeleton'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { Seg } from '@/shared/ui/Seg'
import { Zone } from '@/shared/ui/Zone'
import { Col, Row, Section } from './Frame'

const noop = () => undefined

export function Heads() {
  const [tab, setTab] = useState('Open')
  return (
    <Section id="head" n="04" title="Page head" intro="One title, one primary action in the same place on every screen, everything else in the ⋯ menu. Each box below is one page's head." bare>
      <div className="gal-shell">
        <PageHead title="Title only" />
      </div>
      <div className="gal-shell">
        <PageHead
          title="Open orders"
          sub="Everything not yet delivered."
          actions={<Btn>New order</Btn>}
          more={[
            { label: 'Export', onSelect: noop },
            { label: 'Print', hint: 'The rows on screen', onSelect: noop },
          ]}
        />
      </div>
      <div className="gal-shell">
        <PageHead
          band
          eyebrow="Order"
          title="4192254-2"
          copy="order number"
          sub="118 Sara Ln, Johnstown, PA · MGR · LIEN"
          parent={{ to: '/gallery', label: 'Orders' }}
          actions={<Btn variant="outline">Report</Btn>}
          aside={<Due at={hrs(15)} zone={TZ} both />}
          figures={
            <Kpis label="This order">
              <Kpi title="Stage" value="Typing" />
              <Kpi title="Left" value="2 h 16 min" tone="warn" />
              <Kpi title="Charges" value={2} onClick={noop} hint="Show the charges" />
            </Kpis>
          }
          tabs={<Tabs id="gal-head" tabs={[['Open', 3], 'Done']} value={tab} onChange={setTab} />}
        />
        <TabPanel id="gal-head" index={tab === 'Open' ? 0 : 1}>
          <p className="gal-small">The panel of the {tab} tab.</p>
        </TabPanel>
      </div>
      <Col label="Headings inside a page: section, embedded and a section's sub-line">
        <SectionHead>Past due, needs attention first</SectionHead>
        <EmbedHead title="By department" sub="Time against budget, last 30 days" actions={<Btn size="sm" variant="outline">Export</Btn>} />
        <SecHead sub="14 active · 2 inactive. Each keeps its own formats, turnaround and rates." actions={<Btn size="sm">Add a client</Btn>} />
      </Col>
    </Section>
  )
}

export function Pills() {
  const statuses = useStatuses()
  const [on, setOn] = useState('mine')
  const press = (k: string) => ({ on: on === k, onClick: () => setOn(k) })
  return (
    <Section id="pills" n="06" title="Pills and chips" intro="Colour never speaks alone: every state is a dot or a mark and a word. Red, amber and green appear only here, in counts and in bars.">
      <Col label="Chip: five kinds, and plain">
        <Row>
          <Chip>Draft</Chip>
          <Chip kind="b">Never checked</Chip>
          <Chip kind="v">Paid</Chip>
          <Chip kind="r">Part paid</Chip>
          <Chip kind="d">Overdue</Chip>
          <Chip plain>Open</Chip>
          <LinkPill status="ok" />
          <LinkPill status="broken" />
          <LinkPill status="moved">Moved to a new address</LinkPill>
        </Row>
      </Col>
      <Col label="Status: the company's colours by nearest hue, and one with no colour">
        <Row>
          {statuses.map(([code]) => (
            <Status key={code} code={code} />
          ))}
          <Status code="A status the company removed" />
        </Row>
        <Row>
          <TierChip tier="rush" />
          <TierChip tier="priority" />
          <TierChip tier="standard" />
        </Row>
      </Col>
      <Col label="Late, zone and due: on time, late, both zones, a paused clock and a note">
        <Row>
          <LateChip for="3h 20m" />
          <Zone z="ET" />
          <Zone z="IST" />
        </Row>
        <div className="gal-g3">
          <Due at={hrs(24)} zone={TZ} />
          <Due at={hrs(-6)} zone={TZ} />
          <Due at={hrs(15)} zone={TZ} both />
          <Due at={hrs(15)} zone={TZ} both standing="paused" pausedAt={hrs(0.3)} />
          <Due at={hrs(2)} zone={TZ} note="Short 16.8h for the stages left" />
          <Due at={hrs(-40)} sent={hrs(-41)} zone={TZ} bare />
        </div>
      </Col>
      <Col label="Pill: off, on, urgent, waiting, with a count, disabled">
        <Row>
          <Pill {...press('all')}>All</Pill>
          <Pill {...press('mine')} count={12}>
            Mine
          </Pill>
          <Pill urgent {...press('late')} count={3}>
            Past due
          </Pill>
          <Pill tone="waiting" {...press('waiting')} count={2}>
            Waiting
          </Pill>
          <Pill disabled why="Nothing was delivered this week.">
            Delivered
          </Pill>
        </Row>
      </Col>
    </Section>
  )
}

const SCALE = { '1': 'Critical', '2': 'Non critical', '3': 'MIS', '4': 'Average', '5': 'Good' } as const
type Score = keyof typeof SCALE
const SCORES = (Object.keys(SCALE) as Score[]).map((v) => [v, v, undefined, Number(v) <= 3 ? 'danger' : undefined] as const)

export function TabsSegs() {
  const [tab, setTab] = useState('Details')
  const [view, setView] = useState<'mine' | 'team' | 'late'>('mine')
  const [shape, setShape] = useState<'list' | 'board'>('list')
  const [score, setScore] = useState<Score | ''>('3')
  const [quick, setQuick] = useState('all')
  return (
    <Section id="tabs" n="07" title="Tabs and segments" intro="Tabs change the view inside a page and scroll sideways when they run out of room. A segmented control picks one of a few; quick views filter a list and show their count.">
      <Tabs tabs={['Details', ['Assignment', 2], 'Quality', ['Documents', 3], 'County links', 'Charges', 'History', 'Commitment report', 'Notes']} value={tab} onChange={setTab}>
        <p className="gal-small">The {tab} tab's panel.</p>
      </Tabs>
      <Row>
        <Seg
          label="Saved views"
          value={view}
          onChange={setView}
          options={[
            ['mine', 'My queue', 12],
            ['team', 'Team', 17, 'warning'],
            ['late', 'Past due', 2, 'danger'],
          ]}
        />
        <Seg label="Show as" value={shape} onChange={setShape} options={[['list', 'List'], ['board', 'Board']]} />
      </Row>
      <Col label="A score: press 1 to 5 while it has focus; the caption is the scale's word">
        <Seg label="Accuracy" options={SCORES} value={score} onChange={setScore} caption={score ? SCALE[score] : 'Not scored'} />
      </Col>
      <Col label="Quick views: four out, the rest under More">
        <Row>
          <QuickViews
            views={[
              { key: 'all', label: 'All', count: 76 },
              { key: 'mine', label: 'Mine', count: 12 },
              { key: 'late', label: 'Past due', count: 3, urgent: true },
              { key: 'waiting', label: 'Waiting', count: 3, tone: 'waiting' },
              { key: 'sent', label: 'Sent this week', count: 41 },
              { key: 'canceled', label: 'Canceled', count: 2 },
            ]}
            active={quick}
            onPick={setQuick}
          />
        </Row>
      </Col>
    </Section>
  )
}

export function Messages() {
  return (
    <Section id="messages" n="11" title="Messages" intro="Explain, don't hide. A banner tells the whole page something; a refusal sits where the action was tried; an empty state says why it is empty and what happens next.">
      <Col>
        <Banner tone="danger" title="This order cannot be delivered on time">
          The stages still to run need 10.8h of work and the deadline passed 6h ago. Tell the client now, or move it to someone who can compress the remaining stages.
        </Banner>
        <Banner tone="warning" title="Behind its internal checkpoint" action={<Btn variant="outline" size="sm">Open the plan</Btn>}>
          Still deliverable: 2h left against 1.6h of remaining work, but the slack is being spent.
        </Banner>
        <Banner
          tone="info"
          role="status"
          title="Waiting on the client · Doc Req"
          below={
            <KeyValues
              rows={[
                ['Reason', 'Deed book 412 page 88 cannot be read. Asked the client for a clean copy.'],
                ['Set by', 'Sathya Moorthy · 08/03 10:12 AM IST'],
                ['Comes back to', 'Search'],
              ]}
            />
          }
          action={<Btn size="sm">It is in: resume Search</Btn>}
        >
          The clock is paused. 14h 41m were left when it stopped.
        </Banner>
        <Banner tone="success" title="All 4 links working as of the last check." />
        <Refusal cap="all" what="change county records" back={<Btn size="sm" variant="outline">Back to counties</Btn>} />
        <Fault text="The connection dropped before the rating was saved. Nothing was changed." />
        <Assumption title="These are the right figures in the right shape, not portal-ready files">Check each one against the portal's current format, and with the CA, before filing.</Assumption>
      </Col>
      <div className="gal-g3">
        <Empty>Nothing of this kind on the order yet.</Empty>
        <Empty icon={<Icon name="search" />} title="No orders match" action={<Btn size="sm" variant="outline">Clear filters</Btn>}>
          Nothing is past due for MGR in Search. Clear the filters to see all 24.
        </Empty>
        <Empty good title="Your queue is clear">
          Everything assigned to you today is done. New work appears here the moment it is assigned to you.
        </Empty>
      </div>
      <LoadFailed what="The Turnaround report" onRetry={noop} />
      <Col label="Loading: skeleton pieces the size of what replaces them">
        <Loading className="gal-g3">
          <div className="gal-col">
            <Skeleton />
            <Skeleton className="w-2/3" />
          </div>
          <div className="gal-col">
            <SkeletonText />
            <SkeletonValue />
          </div>
          <SkeletonLines lines={3} />
        </Loading>
        <SkeletonPage shape="detail" />
        <DataTable noun="orders" min={600} cols={[{ l: 'Order', w: 140 }, { l: 'County', f: 1 }, { l: 'Status', w: 120 }]} rows={[]} loading emptyText="No orders match." />
      </Col>
    </Section>
  )
}
