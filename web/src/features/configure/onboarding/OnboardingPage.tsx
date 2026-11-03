import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Field, Fields } from '@/shared/ui/Form'
import { Input, Select } from '@/shared/ui/Controls'
import { PageHead } from '@/shared/ui/PageHead'
import { List, ListItem } from '@/shared/ui/List'
import { RequireCap } from '@/shared/ui/RequireCap'
import { US_STATES } from '@/data/catalog'

const PLANS = ['Starter · 4 seats', 'Professional · 8 seats', 'Professional · 12 seats']

const STEPS: [string, string][] = [
  ['The company', 'Name, home state and the plan it starts on.'],
  ['People', 'Invite the first admin and the department leads.'],
  ['Counties', 'The places it can take work in — intake validates against this.'],
  ['Products', 'What it sells, at what fee, against what turnaround.'],
]

function Onboarding() {
  const navigate = useGo()
  const [name, setName] = useState('')
  const [state, setState] = useState('PA')
  const [plan, setPlan] = useState('Starter · 4 seats')

  return (
    <>
      <Btn variant="outline" size="sm" className="mb-3.5" onClick={() => navigate({ to: '/dash' })}>
        ← Back
      </Btn>

      <PageHead
        title="Add a company"
        sub="A separate workspace. Staff, orders, clients, counties and quality data are private to it."
      />

      <Card>
        <CardHead title="The company" />
        <CardBody>
        <Fields>
          <Field label="Company name">
            <Input
              field
              value={name}
              placeholder="Cascade Abstract"
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Home state">
            <Select
              field
              value={state}
              onChange={setState}
              options={Object.entries(US_STATES).map(([k, v]) => [k, `${k} — ${v}`] as const)}
            />
          </Field>
          <Field label="Plan" hint="Seats can change later; the plan sets the ceiling.">
            <Select field value={plan} onChange={setPlan} options={PLANS.map((x) => [x, x] as const)} />
          </Field>
        </Fields>
        <Banner tone="info" margin="16px 0 0">
          A workspace is created on the server, which is not connected yet. Nothing typed here is
          saved and no company is added.
        </Banner>
        <div className="mt-4">
          <Btn disabled why="A workspace is created on the server, which is not connected yet.">Create the workspace</Btn>
        </div>
        </CardBody>
      </Card>

      <Card top={16}>
        <CardHead title="What happens next" />
        <List bare>
          {STEPS.map(([title, detail], i) => (
            <ListItem
              key={title}
              icon={<Chip kind={i === 0 ? 'b' : 'n'} plain>{i + 1}</Chip>}
              title={title}
              detail={detail}
              right={i === 0 ? <Chip kind="b">Now</Chip> : null}
            />
          ))}
        </List>
      </Card>
    </>
  )
}

export default function OnboardingRoute() {
  return (
    <RequireCap cap="people">
      <Onboarding />
    </RequireCap>
  )
}
