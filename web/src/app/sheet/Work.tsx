import { useState, type ReactNode } from 'react'
import { ActivityFeed, Composer, type FeedEntry } from '@/shared/ui/ActivityFeed'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Chip, Status } from '@/shared/ui/Chip'
import { PunchClock, PunchLine } from '@/shared/ui/clock/PunchClock'
import { PlacePick, PlaceSwitch } from '@/shared/ui/clock/PlacePick'
import { CorrectionForm, OvertimeClaimForm, SwapAskForm } from '@/shared/ui/clock/RequestForms'
import { DecideButtons, whyNot } from '@/shared/ui/DecideButtons'
import { Held } from '@/shared/ui/Held'
import { KeyValues } from '@/shared/ui/DetailList'
import { MonthCalendar, type CalCell } from '@/shared/ui/MonthCalendar'
import { fmtDate } from '@/shared/lib/format'
import { Paper, PaperHead } from '@/shared/ui/Paper'
import { ApprovalCard, DecidedRow, RequestCard, type RequestStatus } from '@/shared/ui/RequestCard'
import { ReturnedLine } from '@/shared/ui/ReturnedLine'
import { Steps, type Step, type StepState } from '@/shared/ui/Steps'
import { useUi } from '@/shared/ui/UiProvider'
import { WorkingCard } from '@/shared/ui/WorkingCard'
import { Col, Narrow, Row, Section } from './Frame'
import { LONG } from './seed'

const PUNCH = {
  out: { status: { kind: 'n', label: 'Checked out' }, figure: '0:00', out: '—', act: 'Check in' },
  in: { status: { kind: 'v', label: 'Checked in' }, figure: '6:10', out: '—', act: 'Check out' },
  break: { status: { kind: 'r', label: 'On a break' }, figure: '6:10', out: '—', act: 'End the break' },
} as const

function Clocks() {
  const { openModal, closeModal, toast } = useUi()
  const ask = () =>
    openModal({
      title: 'Correct a day',
      body: (
        <CorrectionForm
          onCancel={closeModal}
          onDone={(m) => {
            closeModal()
            toast(m)
          }}
        />
      ),
    })
  return (
    <>
      {(Object.keys(PUNCH) as (keyof typeof PUNCH)[]).map((k) => (
        <PunchClock
          key={k}
          status={PUNCH[k].status}
          shift="Night shift · Wed 18 Nov"
          figure={PUNCH[k].figure}
          unit="worked tonight"
          zone="IST"
          facts={k === 'out' ? [] : [['In', '8:04 PM'], ['Breaks', '0:22 of 0:30'], ['Out', PUNCH[k].out]]}
          actions={
            <>
              {k === 'out' ? <PlacePick value="office" onChange={() => undefined} /> : null}
              <Btn size="lg">{PUNCH[k].act}</Btn>
              {k === 'in' ? (
                <>
                  <PlaceSwitch place="office" onSwitch={() => undefined} />
                  <Btn variant="outline">Start a break</Btn>
                  <Btn variant="outline" onClick={ask}>
                    Correct a day
                  </Btn>
                </>
              ) : null}
            </>
          }
        />
      ))}
      <PunchClock
        status={{ kind: 'n', label: 'No time clock' }}
        shift="Today"
        figure="—"
        zone="IST"
        facts={[]}
        actions={
          <Btn size="lg" disabled why="This account has no staff record, so it has no time clock.">
            Check in
          </Btn>
        }
      >
        <Banner tone="warning">This account has no staff record, so it has no time clock. Ask a company admin to add you to the roster.</Banner>
      </PunchClock>
    </>
  )
}

function Asks() {
  const { openModal, closeModal, toast } = useUi()
  const done = (m: string) => {
    closeModal()
    toast(m)
  }
  return (
    <PunchLine
      status={PUNCH.in.status}
      figure="6:10 worked today"
      action={
        <>
          <Btn variant="outline" onClick={() => openModal({ title: 'Claim overtime', body: <OvertimeClaimForm onCancel={closeModal} onDone={done} /> })}>
            Claim overtime
          </Btn>
          <Btn variant="outline" onClick={() => openModal({ title: 'Swap a shift', body: <SwapAskForm peers={[{ id: 'pk', name: 'Pavan Kumar' }]} onCancel={closeModal} onDone={done} /> })}>
            Swap a shift
          </Btn>
        </>
      }
    />
  )
}

const CELLS: CalCell[] = Array.from({ length: 14 }, (_, i) => ({
  key: `d${i}`,
  n: i + 15,
  out: false,
  off: i % 7 === 0 || i % 7 === 6,
  today: i === 4,
  selected: i === 5,
  label: `${i + 15} November`,
  ...(i === 11 ? { holiday: 'Thanksgiving' } : {}),
  events: i === 2 ? [{ key: 'e', name: 'Uma Sankar', kind: 'v' as const }] : [],
  dots: i === 2 ? [{ key: 'e', colour: 'var(--success-text)' }] : [],
}))

function Working() {
  const [done, setDone] = useState(0)
  return (
    <>
      <WorkingCard
        label="Working now"
        stage={<Status code="typing" />}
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
      <WorkingCard
        label="On your desk"
        stage={<Status code="docreq" />}
        state={<Chip kind="r">Clock stopped</Chip>}
        due={{ label: 'Due to the client', value: '14 h 41 min left when it stopped', lines: ['Waiting on the client since 10:12 AM IST'] }}
        actions={<Btn variant="outline">It is in: resume Search</Btn>}
      >
        <h3 className="tf-heading">77 Ridge Rd, Ebensburg</h3>
        <p>Cambria County · MGR · Deed book 412 page 88 cannot be read.</p>
      </WorkingCard>
    </>
  )
}

const STEPS = [
  { id: 'count', title: 'Count the work', text: 'Every order delivered in October is counted.', act: 'Count' },
  { id: 'review', title: 'Review the drafts', text: 'Each client has one draft. Open one to see every line before it is issued.', act: 'Mark reviewed', keep: true, body: <Row><Btn size="sm" variant="outline">Open a draft</Btn></Row> },
  { id: 'issue', title: 'Issue the invoices', tag: '3 to do', text: 'An invoice gets its number when it is issued. After that a change is a credit note.', act: 'Issue all 3', body: <Chip kind="r">Meridian Lending has no billing address</Chip> },
  { id: 'send', title: 'Send to the clients', text: 'Nothing to send until an invoice is issued.', act: 'Send', body: 'Shown only while this step is now.' },
]

const stepState = (i: number, at: number): StepState => (i < at ? 'done' : i === at ? 'now' : 'todo')

const WAITING: RequestStatus = { kind: 'r', label: 'Waiting' }

const FEED: FeedEntry[] = [
  { id: 'f1', who: 'Gowthami', text: 'added a note', quote: 'The 2019 mortgage has no release on record. Asked the county for the book and page.', when: 'Today, 9:14 PM IST', kind: 'note', action: <Btn size="sm" variant="ghost">Edit</Btn> },
  { id: 'f2', who: null, text: 'moved the order from Search to Search QC', when: 'Today, 8:40 PM IST', kind: 'move' },
  { id: 'f3', who: 'Gowthami', text: 'asked for a charge: Online access, Landex', when: 'Today, 8:02 PM IST', kind: 'charge' },
]

function Requests() {
  const [done, setDone] = useState<ReactNode>(null)
  const fact = 'Mon 23 – Fri 27 Nov · 5 days'
  return (
    <>
      <Col label="Request card: waiting with Withdraw, and decided">
        <RequestCard kind="Casual leave" status={WAITING} fact="Tue 24 – Thu 26 Nov · 3 days · with JP Ramesh" action={<Btn size="sm" variant="outline">Withdraw</Btn>} />
        <RequestCard kind="Punch correction" status={{ kind: 'v', label: 'Approved' }} fact="Mon 16 Nov · check-out added at 5:02 AM IST" />
      </Col>
      <Col label="Approval card: facts and a note with the reason asked in place, the viewer's own, and decided both ways">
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
        <DecidedRow outcome="approved">
          <b>Uma Sankar</b> · Shift swap · Thu 19 Nov with Pavan Kumar
        </DecidedRow>
        <DecidedRow outcome="declined">
          <b>Pavan Kumar</b> · Overtime · Tue 17 Nov · 2 hours · “Not asked for in advance”
        </DecidedRow>
      </Col>
    </>
  )
}

function Feed() {
  const [said, setSaid] = useState<FeedEntry[]>([])
  return (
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
  )
}

function LongText() {
  const act = <Btn size="sm">{LONG.act}</Btn>
  return (
    <Col label="Long text in a 20rem box: a 60-character name, a 140-character fact, a 40-character button">
      <div className="gal-row items-start">
        <Narrow>
          <WorkingCard label="Working now" state={<Chip kind="v">Working</Chip>} due={{ label: 'Due to the client', value: 'in 2 h 40 min', lines: ['Wed 18 Nov, 4:00 PM ET', 'Thu 19 Nov, 2:30 AM IST'] }} actions={<Btn>{LONG.act}</Btn>}>
            <h3 className="tf-heading">{LONG.name}</h3>
            <p>{LONG.fact}</p>
          </WorkingCard>
        </Narrow>
        <Narrow>
          <PunchClock status={{ kind: 'v', label: 'Checked in' }} shift={LONG.name} figure="6:10" unit="worked tonight" zone="IST" facts={[['In', LONG.fact]]} actions={<Btn size="lg">{LONG.act}</Btn>} />
        </Narrow>
        <Narrow>
          <Steps label="Long steps" steps={[{ id: 'a', title: LONG.name, tag: '3 to do', text: LONG.fact, state: 'now', action: act }]} />
        </Narrow>
        <Narrow>
          <RequestCard kind={LONG.name} status={WAITING} fact={LONG.fact} action={act} />
          <DecidedRow outcome="declined">
            <b>{LONG.name}</b> · {LONG.fact}
          </DecidedRow>
        </Narrow>
        <Narrow>
          <ApprovalCard who={LONG.name} kind="Search · Casual leave" status={WAITING} fact={LONG.fact} facts={[['Cover', LONG.fact]]} note={{ from: LONG.name, text: LONG.fact }} actions={act} />
        </Narrow>
        <Narrow>
          <Composer label="Add a long note" send={LONG.act} onSend={() => Promise.resolve(null)} />
          <ActivityFeed label="Long activity" entries={[{ id: 'l', who: LONG.name, text: LONG.fact, quote: LONG.fact, when: 'Today, 9:14 PM IST', kind: 'note', action: act }]} empty="" />
        </Narrow>
        <Narrow>
          <Paper mark="DRAFT">
            <PaperHead aside={<b>₹1,21,552</b>}>
              <b>{LONG.name}</b>
              <p>{LONG.fact}</p>
            </PaperHead>
            {act}
          </Paper>
        </Narrow>
      </div>
    </Col>
  )
}

export function WorkPieces() {
  const [at, setAt] = useState(1)
  const steps: Step[] = STEPS.map(({ act, ...s }, i) => ({ ...s, state: stepState(i, at), action: <Btn size="sm" onClick={() => setAt(i + 1)}>{act}</Btn>, undo: <Btn size="sm" variant="ghost" onClick={() => setAt(i)}>Undo</Btn> }))
  return (
    <Section id="desk" n="15" title="Work: the desk, the clock, checklists and requests" intro="The card for the order being worked, the punch clock with one big button that says the next thing to do, the monthly checklist, what I asked for and what I decide, the activity feed and the printed page.">
      <span className="gal-label">Working card: working, and with the clock stopped</span>
      <Working />
      <span className="gal-label">Returned line: work QC sent back, with who and the note, and while the note loads</span>
      <ReturnedLine by="Jaya R" text="Parcel number is wrong, page 2" />
      <ReturnedLine by="QC" text="" />
      <span className="gal-label">Punch clock: out, in, on a break, and refused</span>
      <Clocks />
      <span className="gal-label">Punch line: the clock as one line, with the asks it opens</span>
      <Asks />
      <span className="gal-label">Month calendar: rest days, today, the picked day, a holiday and a person off</span>
      <MonthCalendar cells={CELLS} onPick={() => undefined} />
      <span className="gal-label">Steps: done, now with a body and an action, to do; Review keeps its body once done; held against a double press</span>
      <Held>
        <Steps label="Billing for October" steps={steps} />
      </Held>
      <Requests />
      <Feed />
      <div className="gal-g2 items-start">
        <Col label="Paper with a mark">
          <Paper mark="DRAFT">
            <PaperHead aside={<b className="text-page">₹21,552</b>}>
              <b>Keystone Abstract</b>
              <p>Payslip for October 2026 · not approved yet</p>
            </PaperHead>
            <KeyValues rows={[['Name', 'Sathya Moorthy'], ['Department', 'Search'], ['Working days', '22']]} />
          </Paper>
        </Col>
        <Col label="Paper without one">
          <Paper>
            <PaperHead aside={<b className="text-page">$1,285.09</b>}>
              <b>Invoice INV-2026-0805</b>
              <p>Meridian Lending · issued {fmtDate(new Date(2026, 7, 3))}</p>
            </PaperHead>
            <KeyValues rows={[['Orders', '14'], ['Terms', 'Net 30']]} />
          </Paper>
        </Col>
      </div>
      <LongText />
    </Section>
  )
}
