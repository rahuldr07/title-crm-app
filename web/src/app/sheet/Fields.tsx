import { Icon } from '@/shared/ui/Icon'
import { useEffect, useState } from 'react'
import { z } from 'zod/mini'
import { PRODUCTS } from '@/data/catalog'
import { useStaff } from '@/domain/people/roster'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { TZ } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/Button'
import { Combobox } from '@/shared/ui/Combobox'
import { Checkbox, Radio, Select, Switch, Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { PasswordInput } from '@/shared/ui/PasswordInput'
import { CodeBoxes } from '@/shared/ui/CodeBoxes'
import { DatePicker } from '@/shared/ui/DatePicker'
import { DraftBar } from '@/shared/ui/DraftBar'
import { ActionBar, Field, Fields, Form, FormActions, FormAlert, ReadOnly, SaveState } from '@/shared/ui/Form'
import { MentionInput } from '@/shared/ui/MentionInput'
import { PersonPicker } from '@/shared/ui/PersonPicker'
import { Why } from '@/shared/ui/Why'
import { Col, Section } from './Frame'
import { COUNTY_OPTIONS } from './seed'

const PAN = z.object({ pan: z.string().check(z.regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'PAN is five letters, four digits and a letter.')) })
const SHIFT = z.object({ shift: z.string().check(z.minLength(1, 'Pick a shift. It sets when this person’s day starts in IST.')) })
const NOTE = z.object({ note: z.string().check(z.minLength(1, 'Write the note before saving.')) })

const SHIFTS = [
  ['day', 'Day, 6 AM to 3 PM IST'],
  ['late', 'Late, 2 PM to 11 PM IST'],
] as const

const SearchIcon = () => (
  <Icon name="search" size={16} />
)

const noop = () => undefined

function OneTimeCode() {
  const [code, setCode] = useState('28')
  return (
    <div className="grid gap-1">
      <span className="text-sm font-semibold">Code from the app</span>
      <CodeBoxes value={code} onChange={setCode} onDone={setCode} />
    </div>
  )
}

function Pickers() {
  const staff = useStaff()
  const [county, setCounty] = useState('Cambria, PA')
  const [person, setPerson] = useState('')
  const [products, setProducts] = useState<string[]>(['COS', 'TOS'])
  const [client, setClient] = useState<string[]>([])
  const [day, setDay] = useState<Date | null>(null)
  const [message, setMessage] = useState('')
  const form = useZodForm(SHIFT, { shift: '' })
  useEffect(() => {
    void form.trigger()
  }, [form])
  return (
    <Fields>
      <Field label="County" hint="A combobox: grouped by state, with search.">
        <Combobox field search value={county} onChange={setCounty} options={COUNTY_OPTIONS} />
      </Field>
      <Field label="Products this client orders" hint="Multi: each choice keeps its check.">
        <Combobox field multi value={products} onChange={setProducts} options={PRODUCTS.map((p) => ({ v: p.id, label: p.id, desc: p.n }))} />
      </Field>
      <Field label="Give Search to" hint="Everyone is listed with today's load. Someone on leave or at target can still be picked, and it says so.">
        <PersonPicker label="Give Search to" people={staff} value={person} onChange={setPerson} stage="Search" clear="Nobody yet" />
      </Field>
      <Field label="Joining date" hint="Typed in the company's format or picked; the zone is printed beside it.">
        <DatePicker field zone={TZ} value={day} onChange={setDay} />
      </Field>
      <Field label="A message with mentions" as="group" id="gal-mention" hint="Type @ and a name: the list follows the caret, and Enter or Tab picks.">
        <div className="rounded-ctl border border-control px-3 py-2">
          <MentionInput
            label="Message"
            rows={2}
            value={message}
            onChange={setMessage}
            insert={(o) => `@${o.label} `}
            suggest={(before) => {
              const m = /(^|\s)@(\w*)$/.exec(before)
              const q = (m?.[2] ?? '').toLowerCase()
              const options = staff.filter((p) => p.n.toLowerCase().startsWith(q)).slice(0, 6).map((p) => ({ v: p.id, label: p.n }))
              return m && options.length ? { at: m.index + (m[1] ?? '').length, title: 'People', options, person: true } : null
            }}
          />
        </div>
      </Field>
      <Form form={form} onSubmit={noop} guard={false}>
        <Field label="Shift" name="shift">
          <Combobox field options={SHIFTS} />
        </Field>
      </Form>
      <Field label="Role">
        <Combobox field disabled why="Changing a role needs the people capability." value="staff" options={[['staff', 'Staff']]} />
      </Field>
      <Field label="Payroll month">
        <Select field value="aug" onChange={noop} disabled why="Payroll is closed for this month." options={[['aug', 'August 2026']]} />
      </Field>
      <Field label="A filter in a bar" as="group" id="gal-facet">
        <div className="gal-row">
          <Combobox facet multi label="Client" options={['MGR', 'KEY', 'ALT'].map((v) => ({ v, label: v, meta: '4' }))} value={client} onChange={setClient} />
          <Combobox facet multi label="Product" options={PRODUCTS.map((p) => [p.id, p.id] as const)} value={products} onChange={setProducts} />
        </div>
      </Field>
    </Fields>
  )
}

function Choices() {
  const [tick, setTick] = useState(true)
  const [radio, setRadio] = useState('days')
  const [kind, setKind] = useState('casual')
  const [shortcuts, setShortcuts] = useState(true)
  return (
    <>
      <Field label="Leave type" as="group" id="gal-kind">
        <div className="tf-choices" role="radiogroup" aria-labelledby="gal-kind">
          {(
            [
              ['casual', 'Casual leave', '8 days left'],
              ['sick', 'Sick leave', '5 days left'],
              ['earned', 'Earned leave', '12 days left'],
            ] as const
          ).map(([k, title, detail]) => (
            <Radio key={k} field name="gallery-kind" card={{ title, detail }} checked={kind === k} onChange={() => setKind(k)} />
          ))}
        </div>
      </Field>
      <div className="gal-g3">
        <Col label="Tick box: on, off, some, disabled">
          <Field layout="wrap" className="tf-choice" label="Keep me signed in on this device">
            <Checkbox field checked={tick} onChange={(e) => setTick(e.target.checked)} />
          </Field>
          <Field layout="wrap" className="tf-choice" label="Flag it now">
            <Checkbox field checked={!tick} onChange={(e) => setTick(!e.target.checked)} />
          </Field>
          <Field layout="wrap" className="tf-choice" label="Some of these 24 orders">
            <Checkbox
              field
              checked={false}
              ref={(el: HTMLInputElement | null) => {
                if (el) el.indeterminate = true
              }}
              onChange={noop}
            />
          </Field>
          <Field layout="wrap" className="tf-choice" label="Locked with the month">
            <Checkbox field checked disabled onChange={noop} />
          </Field>
        </Col>
        <Col label="Radio">
          {(
            [
              ['days', 'Whole days'],
              ['half', 'First half'],
            ] as const
          ).map(([k, text]) => (
            <Field key={k} layout="wrap" className="tf-choice" label={text}>
              <Radio field name="gallery-length" checked={radio === k} onChange={() => setRadio(k)} />
            </Field>
          ))}
        </Col>
        <Col label="Switch: acts at once">
          <Field layout="wrap" className="tf-choice" label="Single-key shortcuts">
            <Switch field checked={shortcuts} onChange={setShortcuts} />
          </Field>
          <Field layout="wrap" className="tf-choice" label="Scores visible to the person rated">
            <Switch field checked={!shortcuts} onChange={(on) => setShortcuts(!on)} />
          </Field>
          <Field layout="wrap" className="tf-choice" label="Pause the clock on Hold">
            <Switch field checked disabled onChange={noop} />
          </Field>
        </Col>
      </div>
    </>
  )
}

export function FieldsSection() {
  const [rows, setRows] = useState('25')
  const form = useZodForm(PAN, { pan: 'ABCDE12' })
  useEffect(() => {
    void form.trigger()
  }, [form])
  return (
    <Section id="fields" n="08" title="Fields" intro="The label sits on top and never disappears. Only optional fields are marked. The unit is part of the field, an error says what to change, and a value that is only read is text, not a disabled input. Tab into one to see its focus ring.">
      <Fields>
        <Field label="Client file number">
          <Input field placeholder="As the client wrote it" />
        </Field>
        <Field label="Address">
          <Input field defaultValue="611 Bedford St, Johnstown" />
        </Field>
        <Form form={form} onSubmit={noop} guard={false}>
          <Field label="PAN" name="pan">
            <Input field mono />
          </Field>
        </Form>
        <Field label="Closing balance">
          <Input field mono suffix="USD" defaultValue="4,310.00" disabled aria-describedby="gal-why-balance" />
          <Why id="gal-why-balance">Locked until the month is closed.</Why>
        </Field>
        <Field label="Password">
          <PasswordInput field placeholder="Show or hide it; Caps Lock is flagged" />
        </Field>
        <OneTimeCode />
        <Field label="Parcel">
          <ReadOnly>58-014-212</ReadOnly>
        </Field>
        <Field label="Reference" optional>
          <Input field placeholder="Order # or client reference" />
        </Field>
        <Field label="Amount received">
          <Input field mono prefix="$" suffix="USD" defaultValue="12,285.09" />
        </Field>
        <Field label="Cut-off time">
          <Input field mono zone="IST" defaultValue="18:30" />
        </Field>
        <Field label="Search">
          <Input field type="search" prefix={<SearchIcon />} placeholder="Order #, property or client" />
        </Field>
        <Field label="Rows per page" hint="A select: a short fixed list.">
          <Select field value={rows} onChange={setRows} options={[['25', '25'], ['50', '50'], ['100', '100']]} />
        </Field>
        <Field label="Why this person takes the stage" wide>
          <Textarea field rows={2} placeholder="A reason is recorded with the placement" />
        </Field>
      </Fields>
      <span className="gal-label">Select, combobox, person picker, date picker</span>
      <Pickers />
      <span className="gal-label">Tick box, radio, switch, choice cards</span>
      <Choices />
    </Section>
  )
}

function NoteForm() {
  const form = useZodForm(NOTE, { note: '' })
  const alert = useFormAlert()
  return (
    <Form form={form} onSubmit={() => alert.fail('The order was sent while you were writing, so the note was not added. Open the order again to see where it is.')} guard={false}>
      <FormAlert alert={alert} title="The note was not saved" bottom={14} />
      <Fields>
        <Field label="Note" name="note" wide hint="Type something, then Save: the server's refusal shows above, and the bar says what is unsaved.">
          <Textarea field rows={2} />
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={() => form.reset()}>
          Cancel
        </Btn>
        <Btn submit>Save note</Btn>
      </FormActions>
      <SaveState zone={TZ} />
    </Form>
  )
}

export function Forms() {
  const [draft, setDraft] = useState<{ count: number; fault: string | null }>({ count: 2, fault: 'Notice normally expected cannot be longer than the longest single request. The other change is still here.' })
  return (
    <Section id="forms" n="09" title="Forms" intro="Fields in a grid, the actions in the same right-hand place, a refusal inside the form and never in a toast. A page form says what is unsaved; a settings panel keeps a draft and saves it from one bar.">
      <NoteForm />
      <Col label="Action bar: the one next step, above the bottom navigation on a phone">
        <div>
          <ActionBar>
            <span className="grid text-13">
              <b>Search · 42m</b>
              <span>Since 10:12 AM IST</span>
            </span>
            <Btn>Finish &amp; pass on</Btn>
          </ActionBar>
        </div>
      </Col>
      <Col label="Draft bar: two changes left after a refusal. Leaving this page asks first until they are discarded">
        <div>
          <DraftBar drafts={[{ ...draft, save: () => false, discard: () => setDraft({ count: 0, fault: null }) }]} />
          {draft.count ? null : (
            <Btn size="sm" variant="outline" onClick={() => setDraft({ count: 2, fault: null })}>
              Change two fields
            </Btn>
          )}
        </div>
      </Col>
    </Section>
  )
}
