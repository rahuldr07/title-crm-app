import { useState } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { KeyValues } from '@/shared/ui/DetailList'
import { Field } from '@/shared/ui/Form'
import { HuePicker } from '@/shared/ui/HuePicker'
import { HUES, HUE_HEX } from '@/shared/lib/hue'
import { SectionHead } from '@/shared/ui/PageHead'
import { Sections } from '@/shared/ui/Sections'
import { SettingsHead, SettingsLayout, SettingsSection, type SettingsGroup } from '@/shared/ui/SettingsLayout'
import { Col, Narrow, Section } from './Frame'
import { LONG } from './seed'

const GROUPS: readonly SettingsGroup[] = [
  { label: 'Company', items: [{ id: 'profile', label: 'Company profile' }, { id: 'hours', label: 'Working hours and holidays' }] },
  { label: 'People', items: [{ id: 'roles', label: 'Roles and what each may do' }, { id: 'leave', label: 'Leave policy and kinds' }] },
  { label: 'Money', items: [{ id: 'pay', label: 'Payroll settings' }, { id: 'prefix', label: 'Invoice numbers' }] },
]

const LONG_GROUPS: readonly SettingsGroup[] = [{ label: LONG.name, items: [{ id: 'a', label: LONG.name }, { id: 'b', label: LONG.act }] }]

const PARTS = [
  ['gal-set-clock', 'How the clock runs'],
  ['gal-set-days', 'Working days'],
] as const

const noop = () => undefined

function Hues() {
  const [hex, setHex] = useState<string>(HUE_HEX.teal)
  const [none, setNone] = useState('#888888')
  return (
    <>
      <Col label="Colour palette: a status colour is one of six hues, moved with the arrow keys">
        <Field label="Colour" as="group" hint="The name is always shown beside the colour.">
          <HuePicker field value={hex} onChange={setHex} />
        </Field>
      </Col>
      <Col label="Each hue chosen">
        {HUES.map((hue) => (
          <HuePicker key={hue} label={`Colour, ${hue} chosen`} value={HUE_HEX[hue]} onChange={noop} />
        ))}
      </Col>
      <Col label="None chosen: a stored grey has no hue">
        <HuePicker label="Colour, none chosen" value={none} onChange={setNone} />
      </Col>
      <Col label="Disabled, with its reason">
        <HuePicker label="Colour on the server" value="#6366F1" onChange={noop} disabled why="The server keeps no colour for a status, so it cannot change here." />
      </Col>
      <Col label="In a 20rem box">
        <Narrow>
          <HuePicker label="Colour in a narrow box" value="" onChange={noop} />
        </Narrow>
      </Col>
    </>
  )
}

export function SettingsPieces() {
  const [current, setCurrent] = useState('leave')
  const [long, setLong] = useState('a')
  const label = GROUPS.flatMap((g) => g.items).find((it) => it.id === current)?.label ?? ''
  return (
    <Section id="settings" n="17" title="Settings" intro="The one Settings page: its sections in groups at the side, a strip of pills on a narrow screen, and each section with its own title, line and action. HuePicker is how a status takes one of the six hues. Sections is the older in-page jump list, kept until its last screen moves.">
      <SettingsLayout groups={GROUPS} current={current} onPick={setCurrent}>
        <SettingsHead title={label} sub="What the section is for, in one line." />
        <SettingsSection title="Limits" sub="The limits a request is checked against." actions={<Btn size="sm" variant="outline">Add a kind</Btn>}>
          <KeyValues rows={[['Notice normally expected', '3 days'], ['Longest single request', '10 days']]} />
        </SettingsSection>
        <SettingsSection title="Who covers whom" sub="A department never drops under its minimum because of leave.">
          <KeyValues rows={[['Search', 'at least 5 of 8'], ['Typing', 'at least 6 of 7']]} />
        </SettingsSection>
      </SettingsLayout>
      <Col label="Sections">
        <Sections items={PARTS}>
          {PARTS.map(([id, title]) => (
            <Card padded key={id} id={id}>
              <SectionHead>{title}</SectionHead>
              <KeyValues rows={[['Business day', '9:00 AM to 6:00 PM ET'], ['At risk under', '4 hours']]} />
            </Card>
          ))}
        </Sections>
      </Col>
      <Hues />
      <Col label="Long text in a 20rem box">
        <Narrow>
          <SettingsLayout groups={LONG_GROUPS} current={long} onPick={setLong}>
            <SettingsHead title={LONG.name} sub={LONG.fact} />
            <SettingsSection title={LONG.name} sub={LONG.fact} actions={<Btn size="sm">{LONG.act}</Btn>}>
              <KeyValues rows={[['Checked against', LONG.fact]]} />
            </SettingsSection>
          </SettingsLayout>
        </Narrow>
      </Col>
    </Section>
  )
}
