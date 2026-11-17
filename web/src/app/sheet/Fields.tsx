import { useEffect, useState } from 'react'
import { z } from 'zod/mini'
import { PRODUCTS } from '@/data/catalog'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { TZ } from '@/shared/lib/format'
import { Combobox } from '@/shared/ui/Combobox'
import { Checkbox, Input, Radio, Select, Switch, Textarea } from '@/shared/ui/Controls'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Field, Fields, Form } from '@/shared/ui/Form'
import { Why } from '@/shared/ui/Why'
import { Col, Section } from './Frame'
import { COUNTY_OPTIONS } from './seed'

const PAN = z.object({ pan: z.string().check(z.regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'PAN is five letters, four digits and a letter.')) })

const SearchIcon = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
    <circle cx="7" cy="7" r="4.5" />
    <path d="m10.5 10.5 3 3" />
  </svg>
)

const Req = () => <span className="tf-label__req">*</span>

export function FieldsSection() {
  const [county, setCounty] = useState('Cambria, PA')
  const [day, setDay] = useState<Date | null>(null)
  const [tick, setTick] = useState(true)
  const [radio, setRadio] = useState('days')
  const [kind, setKind] = useState('casual')
  const [shortcuts, setShortcuts] = useState(true)
  const [scores, setScores] = useState(false)
  const form = useZodForm(PAN, { pan: 'ABCDE12' })
  useEffect(() => {
    void form.trigger()
  }, [form])
  return (
    <Section id="fields" n="05" title="Fields and choices" intro="Label above, help under, error replaces help. Codes and amounts are mono.">
      <Fields>
        <Field
          label={
            <>
              Address <Req />
            </>
          }
        >
          <Input field defaultValue="611 Bedford St, Johnstown" />
        </Field>
        <Field label="County" hint="It decides the recording conventions and which links the searcher gets.">
          <Select field value={county} onChange={setCounty} options={COUNTY_OPTIONS.slice(0, 2).map((o) => [o.v, o.label] as const)} />
        </Field>
        <Field label="Amount received">
          <Input field mono prefix="$" suffix="USD" defaultValue="12,285.09" />
        </Field>
        <Field label="Joining date" hint="Drives the first month's pro-rata, leave accrual and gratuity.">
          <DatePicker field zone={TZ} value={day} onChange={setDay} />
        </Field>
        <Form form={form} onSubmit={() => undefined} guard={false}>
          <Field label="PAN" name="pan">
            <Input field mono />
          </Field>
        </Form>
        <Field label="Reference" optional hint="Empty: nothing is entered yet.">
          <Input field placeholder="Order # or client reference" />
        </Field>
        <Field label="Cut-off time">
          <Input field mono zone="IST" defaultValue="18:30" />
        </Field>
        <Field label="Closing balance">
          <Input field mono suffix="USD" defaultValue="4,310.00" disabled aria-describedby="gal-why-balance" />
          <Why id="gal-why-balance">Locked until the month is closed.</Why>
        </Field>
        <Field label="Payroll month">
          <Select field value="aug" onChange={() => undefined} disabled why="Payroll is closed for this month." options={[['aug', 'August 2026']]} />
        </Field>
        <Field label="Search">
          <Input field type="search" prefix={<SearchIcon />} placeholder="Order #, property or client" />
        </Field>
        <Field label="Products" wide>
          <Combobox field multi value={['COS', 'TOS']} onChange={() => undefined} options={PRODUCTS.map((p) => [p.id, p.id] as const)} />
        </Field>
        <Field label="Why this person takes the stage" wide>
          <Textarea field rows={2} placeholder="A reason is recorded with the placement" />
        </Field>
      </Fields>
      <Field label="Leave type" as="group" id="gal-kind">
        <div className="tf-fields" role="radiogroup" aria-labelledby="gal-kind">
          {(
            [
              ['casual', 'Casual leave', '8 days left'],
              ['sick', 'Sick leave', '5 days left'],
              ['earned', 'Earned leave', '12 days left'],
            ] as const
          ).map(([k, title, detail]) => (
            <Radio key={k} label={title} name="gallery-kind" card={{ title, detail }} checked={kind === k} onChange={() => setKind(k)} />
          ))}
        </div>
      </Field>
      <div className="gal-g3">
        <Col label="Checkbox">
          <Field layout="wrap" className="tf-choice" label="Keep me signed in on this device">
            <Checkbox field checked={tick} onChange={(e) => setTick(e.target.checked)} />
          </Field>
          <Field layout="wrap" className="tf-choice" label="Flag it now">
            <Checkbox field checked={!tick} onChange={(e) => setTick(!e.target.checked)} />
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
        <Col label="Switch">
          <Field layout="wrap" className="tf-choice" label="Single-key shortcuts">
            <Switch field checked={shortcuts} onChange={setShortcuts} />
          </Field>
          <Field layout="wrap" className="tf-choice" label="Scores visible to the person rated">
            <Switch field checked={scores} onChange={setScores} />
          </Field>
        </Col>
      </div>
    </Section>
  )
}
