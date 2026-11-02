import { useEffect, useState, type ReactNode } from 'react'
import { z } from 'zod/mini'
import { useSession } from '@/domain/auth/SessionProvider'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { TZ } from '@/shared/lib/format'
import { Assumption, Banner, Empty } from '@/shared/ui/Banner'
import { Btn, IconButton, LinkButton, Pill, Press } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { LineChart } from '@/shared/ui/Chart'
import { Chip } from '@/shared/ui/Chip'
import { Combobox } from '@/shared/ui/Combobox'
import { Checkbox, Input, Radio, Select, Switch, Textarea } from '@/shared/ui/Controls'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Field, Fields, Form } from '@/shared/ui/Form'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { PageHead } from '@/shared/ui/PageHead'
import { RowActions } from '@/shared/ui/RowActions'
import { Loading, Skeleton, SkeletonLines, SkeletonValue } from '@/shared/ui/Skeleton'
import { Seg, Tabs } from '@/shared/ui/Tabs'
import { Tip } from '@/shared/ui/Tip'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { useStepUp } from '@/shared/editors/StepUp'
import { Peek } from '@/shared/ui/Peek'

const COUNTIES = [
  ['shelby', 'Shelby, TN'],
  ['fulton', 'Fulton, GA'],
  ['boyd', 'Boyd, KY'],
] as const

const ROWS: DataRow[] = [
  { id: 'a', k: 'open', c: [{ v: '4193518-1', mono: true }, { v: 'Shelby, TN', s: 'Search QC' }, { v: 'Open', chip: 'b' }, { v: '$120.00', mono: true }] },
  { id: 'b', k: 'late', c: [{ v: '4193519-1', mono: true }, { v: 'Fulton, GA', s: 'Typing' }, { v: 'Late', chip: 'r' }, { v: '$95.00', mono: true, bad: true }] },
  { id: 'c', k: 'open', c: [{ v: '4193520-1', mono: true }, { v: 'Boyd, KY', s: 'Search' }, { v: 'Done', chip: 'v' }, { v: '$140.00', mono: true }] },
]

const COLS = [{ l: 'Order', w: 140, f: 0 }, { l: 'County', f: 1, sort: true }, { l: 'Status', w: 120, f: 0 }, { l: 'Fee', w: 110, f: 0 }]

const POINTS = ['W1', 'W2', 'W3', 'W4', 'W5'].map((tick, i) => ({ tick, value: [4.2, 4.6, null, 4.8, 4.4][i] ?? null, heading: `Week ${i + 1}`, text: 'QC score' }))

const needsEmail = z.object({ email: z.string().check(z.email('Give an address like name@company.com.')) })

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHead title={title} />
      <CardBody>{children}</CardBody>
    </Card>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-2 py-2 sm:grid-cols-[140px_1fr] sm:items-center">
      <Note plain size="label">
        {label}
      </Note>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

function Buttons() {
  const [on, setOn] = useState(true)
  return (
    <Section title="Buttons">
      <Row label="Btn">
        <Btn>Primary</Btn>
        <Btn variant="outline">Ghost</Btn>
        <Btn variant="destructive">Danger</Btn>
        <Btn size="sm">Small</Btn>
      </Row>
      <Row label="Btn disabled">
        <Btn disabled why="Disabled on purpose, to show the state.">Primary</Btn>
        <Btn variant="outline" disabled why="Disabled on purpose, to show the state.">
          Ghost
        </Btn>
        <Btn variant="destructive" disabled why="Disabled on purpose, to show the state.">
          Danger
        </Btn>
      </Row>
      <Row label="Press, link, icon">
        <Press>Press</Press>
        <LinkButton>Link button</LinkButton>
        <IconButton size="icon" label="Close" className="grid size-7.5 place-items-center rounded-md text-h2 hover:bg-bg">
          ×
        </IconButton>
      </Row>
      <Row label="Pill">
        <Pill on={on} onClick={() => setOn(!on)} count={12}>
          On
        </Pill>
        <Pill count={3}>Off</Pill>
        <Pill urgent on count={2}>
          Urgent
        </Pill>
        <Pill disabled why="Disabled on purpose, to show the state.">Disabled</Pill>
      </Row>
    </Section>
  )
}

function Controls() {
  const [seg, setSeg] = useState<'day' | 'week' | 'month'>('week')
  const [pick, setPick] = useState<string>('shelby')
  const [county, setCounty] = useState<string>('fulton')
  const [several, setSeveral] = useState<string[]>(['fulton'])
  const [day, setDay] = useState<Date | null>(null)
  const [tick, setTick] = useState(true)
  const [radio, setRadio] = useState('a')
  const form = useZodForm(needsEmail, { email: 'not-an-address' })
  useEffect(() => {
    void form.trigger()
  }, [form])
  return (
    <Section title="Controls">
      <Fields>
        <Field label="Input" hint="A hint under the field.">
          <Input field placeholder="Type here" />
        </Field>
        <Field label="Input disabled">
          <Input field disabled value="Read only" />
        </Field>
        <Field label="Mono input">
          <Input field mono defaultValue="4193518-1" />
        </Field>
        <Form form={form} onSubmit={() => undefined} guard={false}>
          <Field label="Input with an error" name="email">
            <Input field />
          </Field>
        </Form>
        <Field label="Select">
          <Select field value={pick} onChange={setPick} options={COUNTIES} />
        </Field>
        <Field label="Select disabled">
          <Select field disabled value={pick} onChange={setPick} options={COUNTIES} />
        </Field>
        <Field label="Combobox">
          <Combobox field value={county} onChange={setCounty} options={COUNTIES} />
        </Field>
        <Field label="Combobox, several">
          <Combobox field multi search value={several} onChange={setSeveral} options={COUNTIES} />
        </Field>
        <Field label="Date">
          <DatePicker field zone={TZ} value={day} onChange={setDay} />
        </Field>
        <Field label="Textarea" wide>
          <Textarea field rows={2} placeholder="A longer note" />
        </Field>
      </Fields>
      <Row label="Seg">
        <Seg
          label="Period"
          value={seg}
          onChange={setSeg}
          options={[
            ['day', 'Day'],
            ['week', 'Week'],
            ['month', 'Month'],
          ]}
        />
      </Row>
      <Row label="Checkbox">
        <Field layout="wrap" label=" Checked">
          <Checkbox field checked={tick} onChange={(e) => setTick(e.target.checked)} />
        </Field>
        <Field layout="wrap" label=" Unchecked">
          <Checkbox field checked={!tick} onChange={(e) => setTick(!e.target.checked)} />
        </Field>
        <Field layout="wrap" label=" Disabled">
          <Checkbox field disabled checked />
        </Field>
      </Row>
      <Row label="Radio">
        {['a', 'b'].map((k) => (
          <Field key={k} layout="wrap" label={` Option ${k.toUpperCase()}`}>
            <Radio field name="gallery-radio" checked={radio === k} onChange={() => setRadio(k)} />
          </Field>
        ))}
        <Field layout="wrap" label=" Disabled">
          <Radio field name="gallery-radio" disabled />
        </Field>
      </Row>
      <Row label="Switch">
        <Switch label="Single-key shortcuts" checked={tick} onChange={setTick} />
      </Row>
    </Section>
  )
}

function Surfaces() {
  const [tab, setTab] = useState('Live')
  const [picked, setPicked] = useState(true)
  return (
    <Section title="Surfaces">
      <Row label="Chip">
        <Chip kind="n">Neutral</Chip>
        <Chip kind="b">Brand</Chip>
        <Chip kind="v">Done</Chip>
        <Chip kind="r">Late</Chip>
        <Chip kind="d">Held</Chip>
      </Row>
      <Row label="Tip">
        <Tip text="A tip names what a control does.">
          <Btn variant="outline">Hover or focus me</Btn>
        </Tip>
      </Row>
      <Row label="RowActions">
        <RowActions
          name="Shelby, TN"
          actions={[
            { label: 'Edit', onSelect: () => undefined },
            { label: 'Move up', refused: 'Shelby, TN is already first.', onSelect: () => undefined },
            { label: 'Remove', danger: true, onSelect: () => undefined },
          ]}
        />
      </Row>
      <Tabs tabs={['Live', ['Exceptions', 32], 'Rules']} value={tab} onChange={setTab} />
      <Kpis>
        <Kpi title="Open" value="128" detail="12 due today" />
        <Kpi title="Late" value="7" valueTone="bad" tone="bad" detail="3 since noon" detailTone="bad" />
        <Kpi title="Held" value="4" tone="warn" onClick={() => setPicked(!picked)} pressed={picked} hint="Filter to held orders" />
      </Kpis>
      <div className="mt-4 grid gap-3">
        <Banner kind="b" icon="ℹ" title="Brand banner">
          A banner explains and names the fix.
        </Banner>
        <Banner kind="v" icon="✓" title="Done" />
        <Banner kind="r" icon="⚠" title="Warning" actions={<Btn variant="outline">Fix it</Btn>} />
        <Banner kind="d" icon="⚑" title="Refused" />
        <Assumption title="Assumption">A note on what the screen takes for granted.</Assumption>
        <Empty action={<Btn>Add one</Btn>}>Nothing here yet, and this says why.</Empty>
      </div>
    </Section>
  )
}

function Data() {
  return (
    <Section title="Data">
      <DataTable noun="orders" min={600} cols={COLS} rows={ROWS} emptyText="No orders match." search="Search orders" />
      <div className="mt-4">
        <DataTable noun="orders" min={600} cols={COLS} rows={[]} loading emptyText="No orders match." />
      </div>
      <div className="mt-4 overflow-x-auto">
        <MatrixTable label="Stages by department" min={600}>
          <thead>
            <tr>
              <Th>Department</Th>
              <Th num>Search</Th>
              <Th num>Typing</Th>
              <Th num>QC</Th>
            </tr>
          </thead>
          <tbody>
            {['Production', 'Quality', 'Doc Req'].map((d, i) => (
              <tr key={d}>
                <td>{d}</td>
                <td className="text-right">{12 + i}</td>
                <td className="text-right">{8 - i}</td>
                <td className="text-right">{4 + i}</td>
              </tr>
            ))}
          </tbody>
        </MatrixTable>
      </div>
      <div className="mt-4">
        <LineChart label="QC score by week" points={POINTS} max={5} xLabel="Week" yLabel="Score" />
      </div>
      <Loading className="mt-4 grid gap-3">
        <Skeleton />
        <SkeletonLines lines={3} />
        <SkeletonValue />
      </Loading>
    </Section>
  )
}

export default function Gallery() {
  const { theme, toggleTheme } = useSession()
  const { openModal, closeModal, toast } = useUi()
  const ask = useConfirm()
  const stepUp = useStepUp()
  const [peeking, setPeeking] = useState(false)
  return (
    <div className="wrap grid gap-4">
      <PageHead
        title="Component gallery"
        sub="Every shared wrapper in its states. Hover and focus are live."
        actions={
          <>
            <Seg
              label="Theme"
              value={theme}
              onChange={(t) => t !== theme && toggleTheme()}
              options={[
                ['light', 'Light'],
                ['dark', 'Dark'],
              ]}
            />
            <Btn variant="outline" onClick={() => toast('Saved the gallery.')}>
              Toast
            </Btn>
            <Btn
              onClick={() =>
                openModal({
                  title: 'A dialog',
                  body: <p>Dialogs open through openModal and close on Escape.</p>,
                  footer: (
                    <>
                      <Btn variant="outline" onClick={closeModal}>
                        Cancel
                      </Btn>
                      <Btn onClick={closeModal}>Save</Btn>
                    </>
                  ),
                })
              }
            >
              Open dialog
            </Btn>
            <Btn
              variant="outline"
              onClick={() =>
                ask({
                  intent: 'override',
                  title: 'Damodaran M is at their target',
                  body: 'They have done 34 of a 34 target today, so this order puts them over it.',
                  reason: { label: 'Why Damodaran M takes this Search', placeholder: 'For example: only they have worked Cambria this week' },
                  confirm: 'Give it to Damodaran M',
                  cancel: 'Pick someone else',
                  onConfirm: () => toast('Placed'),
                })
              }
            >
              Open override
            </Btn>
            <Btn
              variant="outline"
              onClick={() => {
                openModal({ title: 'Edit a department', body: <p>The form stays open under the confirm.</p> })
                ask({
                  intent: 'loss',
                  title: 'Remove Search?',
                  body: 'Nobody belongs to it.',
                  confirm: 'Remove Search',
                  cancel: 'Keep it',
                  onConfirm: async () => {
                    await stepUp.confirm('Removing a department takes it off everyone who belongs to it.', 'Remove the department')
                  },
                })
              }}
            >
              Open stacked
            </Btn>
            <Btn variant="outline" onClick={() => setPeeking(true)}>
              Open peek
            </Btn>
            <Peek
              open={peeking}
              onOpenChange={setPeeking}
              eyebrow="Order · peek"
              title="118 Sara Ln, Johnstown"
              sub="4192254-2 · MGR · LIEN · Cambria, PA"
              actions={<Btn size="sm" onClick={() => setPeeking(false)}>Open the order</Btn>}
            >
              <p>A right-hand sheet previews a record from a list without leaving it.</p>
            </Peek>
          </>
        }
      />
      <Buttons />
      <Controls />
      <Surfaces />
      <Data />
    </div>
  )
}
