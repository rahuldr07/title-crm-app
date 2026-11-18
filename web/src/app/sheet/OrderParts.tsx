import { useState } from 'react'
import { wallNow } from '@/shared/lib/clock'
import { TZ, hrs } from '@/shared/lib/format'
import { Banner } from '@/shared/ui/Banner'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Due } from '@/shared/ui/Chip'
import { DecideButtons } from '@/shared/ui/DecideButtons'
import { KeyValues, Timeline } from '@/shared/ui/DetailList'
import { ActionBar } from '@/shared/ui/Form'
import { RowActions } from '@/shared/ui/RowActions'
import { Seg } from '@/shared/ui/Tabs'
import { Track } from '@/shared/ui/Track'
import { WorkControl, type WorkState } from '@/shared/ui/WorkButton'
import { Col, Row, Section } from './Frame'

const SCALE = { '1': 'Critical', '2': 'Non critical', '3': 'MIS', '4': 'Average', '5': 'Good' } as const
type Score = keyof typeof SCALE
const SCORES = (Object.keys(SCALE) as Score[]).map((v) => [v, v, undefined, Number(v) <= 3 ? 'danger' : undefined] as const)

function ScoreRow({ label, ask, start }: { label: string; ask: string; start: Score | '' }) {
  const [score, setScore] = useState<Score | ''>(start)
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-border py-3 first:border-t-0 first:pt-0">
      <div className="min-w-0">
        <b className="block">{label}</b>
        <span className="text-13">{ask}</span>
      </div>
      <Seg label={label} options={SCORES} value={score} onChange={setScore} caption={score ? SCALE[score] : 'Not scored'} />
    </div>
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
  const [decided, setDecided] = useState('')
  return (
    <Section id="order" n="18" title="Order page parts" intro="What the order page is built from: the stage rail, the work timer, the score input, the waiting band, the activity feed and the phone action bar.">
      <span className="gal-label">Stage rail: holder, one line, reassign, waiting and the end</span>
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
      <Track
        label="A waiting order"
        end="Sent"
        steps={[
          { label: 'Search', state: 'blocked', tone: 'waiting', who: 'Sathya Moorthy', meta: 'Waiting · Doc Req' },
          { label: 'Search QC', state: 'todo', who: 'JP Ramesh' },
          { label: 'Typing', state: 'todo', who: 'Pavan Kumar' },
          { label: 'Typing QC', state: 'todo', who: 'Damodaran M' },
          { label: 'RTS', state: 'todo', who: 'Gowthami K' },
        ]}
      />
      <span className="gal-small" role="status">
        {picked ? `Would open the person picker for ${picked}.` : 'A stage with a caret opens the person picker.'}
      </span>

      <span className="gal-label">Work timer, with the next step beside it</span>
      <Work />

      <span className="gal-label">Score input: press 1 to 5 while it has focus</span>
      <div>
        <ScoreRow label="Accuracy" ask="Do the typed values match the instrument?" start="5" />
        <ScoreRow label="Completeness" ask="Is every required section present?" start="3" />
        <ScoreRow label="Formatting" ask="Dates, names, money and recording references to the client format" start="" />
      </div>

      <span className="gal-label">Waiting band</span>
      <Banner
        tone="warning"
        role="status"
        title="Waiting on the client · Doc Req"
        below={
          <KeyValues
            rows={[
              ['Reason', 'Deed book 412 page 88 cannot be read. Asked the client for a clean copy.'],
              ['Set by', 'Sathya Moorthy · 08/03 10:12 AM IST'],
              ['Follow up', 'Tomorrow, 08/04'],
              ['Comes back to', 'Search'],
            ]}
          />
        }
        action={
          <>
            <Btn size="sm">It is in: resume Search</Btn>
            <Btn size="sm" variant="outline">
              Change the follow-up
            </Btn>
          </>
        }
      >
        The clock is paused. 14h 41m were left when it stopped.
      </Banner>

      <div className="gal-g2">
        <Col label="Due in the head: both zones, and a paused clock">
          <Row>
            <Due at={hrs(15)} zone={TZ} both />
            <Due at={hrs(15)} zone={TZ} both standing="paused" pausedAt={hrs(0.3)} />
          </Row>
        </Col>
        <Col label="A menu in groups, each choice with its hint">
          <Row>
          <RowActions
            name="order 4192254-2"
            trigger={<Btn variant="outline">Move to…</Btn>}
            actions={[
              { group: 'Waiting', label: 'Doc Req', hint: 'A document is missing or cannot be read', onSelect: noop },
              { group: 'Waiting', label: 'Clarification', hint: 'The order itself is unclear', onSelect: noop },
              { group: 'Waiting', label: 'Fee Approval', refused: 'Add the charge first; it sends the order here.', onSelect: noop },
              { group: 'Back', label: 'Search', hint: 'Sathya Moorthy gets it again', onSelect: noop },
              { group: 'Close it', label: 'Cancel the order', danger: true, onSelect: noop },
            ]}
          />
          </Row>
        </Col>
      </div>

      <span className="gal-label">Activity: the dot says the kind, a note is quoted, an entry can carry its own action</span>
      <Timeline
        entries={[
          { id: 'w', kind: 'waiting', when: '08/03 10:12 AM IST', who: 'Sathya Moorthy moved it to Doc Req', what: 'Waiting on the client', quote: 'Deed book 412 page 88 cannot be read.' },
          { id: 'n', kind: 'note', when: '08/03 9:58 AM IST', who: 'Sathya Moorthy added a note', what: null, quote: 'Two parcels share this address. Searching both.', action: <LinkButton>Remove</LinkButton> },
          { id: 'c', kind: 'charge', when: '08/03 9:40 AM IST', who: 'Sathya Moorthy recorded a charge', what: 'County copy fee · company card' },
          { id: 'r', kind: 'rating', when: '08/02 6:05 PM IST', who: 'JP Ramesh rated the search 4.3', what: 'Room to improve', action: <LinkButton>Change</LinkButton> },
          { id: 'm', kind: 'move', when: '08/02 4:29 PM IST', who: 'Order received', what: 'MGR · LIEN · Standard', current: true },
        ]}
      />

      <div className="gal-g2 items-start">
        <Card collapsible defaultOpen={false}>
          <CardHead title="Property and parties" />
          <CardBody>
            <KeyValues
              rows={[
                ['Address', '118 Sara Ln, Johnstown, PA 15902'],
                ['County', 'Cambria, PA'],
                ['Parcel', '58-014-212'],
              ]}
            />
          </CardBody>
        </Card>
        <Card collapsible>
          <CardHead title="Charges" actions={<Btn size="sm" variant="outline">Add a charge</Btn>} />
          <CardBody>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>
                <b className="block">Online access</b>
                <span className="text-13">Landex · my own money · amount hidden</span>
              </span>
              <DecideButtons can why="" busy={false} noun="charge" rec="Online access" inline onSettled={noop} onDecide={(d) => Promise.resolve(setDecided(d)).then(() => null)} />
            </div>
            {decided ? <p className="m-0 mt-2 text-13">Decision sent: {decided}.</p> : null}
          </CardBody>
        </Card>
      </div>

      <span className="gal-label">Phone action bar: the one next step, above the bottom navigation</span>
      <ActionBar>
        <span className="grid text-13">
          <b>Search · 42m</b>
          <span>Since 10:12 AM IST</span>
        </span>
        <Btn>Finish &amp; pass on</Btn>
      </ActionBar>
    </Section>
  )
}
