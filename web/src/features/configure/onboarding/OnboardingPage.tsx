import { useState } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Field, Fields } from '@/shared/ui/Form'
import { Input, Select } from '@/shared/ui/Controls'
import { PageHead } from '@/shared/ui/PageHead'
import { List, ListItem } from '@/shared/ui/List'
import { RequireCap } from '@/shared/ui/RequireCap'
import { US_STATES } from '@/data/catalog'
import { setupSteps } from '@/domain/company/setup'
import { useProducts } from '@/domain/clients/clientBook'
import { useStoreSlice } from '@/shared/lib/store'
import { companyStore } from '@/domain/company/companyStore'
import { useCoverage } from '@/domain/counties/counties'
import { useLeaveTypes } from '@/domain/leave/leaveStore'
import { mayVisit } from '@/domain/auth/permissions'
import { useSession } from '@/domain/auth/SessionProvider'
import { useGo } from '@/shared/hooks/useGo'

const PLANS = ['Starter · 4 seats', 'Professional · 8 seats', 'Professional · 12 seats']

function SetUp() {
  const products = useProducts()
  const name = useStoreSlice(companyStore, (c) => c.profile.name)
  useStoreSlice(companyStore, (c) => c)
  useCoverage()
  useLeaveTypes()
  const { me } = useSession()
  const go = useGo()
  const steps = setupSteps(products)
  const left = steps.filter((x) => !x.done).length
  return (
    <>
      <PageHead
        title={`Set up ${name}`}
        sub={left ? `${left} of ${steps.length} steps need a look` : `All ${steps.length} steps are in place`}
      />
      <Card>
        <List bare>
          {steps.map((x, i) => (
            <ListItem
              key={x.key}
              icon={<Chip kind={x.done ? 'v' : 'r'} plain>{x.done ? '✓' : i + 1}</Chip>}
              title={x.title}
              detail={x.detail}
              right={
                <Btn
                  variant={x.done ? 'outline' : 'primary'}
                  size="sm"
                  disabled={!mayVisit(me, x.route)}
                  why="Your role cannot open this screen."
                  onClick={() => go({ to: `/${x.route}`, search: x.tab ? { tab: x.tab, ...(x.sub ? { sub: x.sub } : {}) } : {} })}
                >
                  {x.done ? 'Review' : 'Fix'}
                </Btn>
              }
            />
          ))}
        </List>
      </Card>
    </>
  )
}

function Onboarding() {
  const [name, setName] = useState('')
  const [state, setState] = useState('PA')
  const [plan, setPlan] = useState('Starter · 4 seats')

  return (
    <>
      <SetUp />

      <Card top={24}>
        <CardHead title="Add another company" />
        <CardBody>
        <Fields>
          <Field label="Company name">
            <Input
              field
              value={name}
              placeholder="For example, Cascade Abstract"
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Home state">
            <Select
              field
              value={state}
              onChange={setState}
              options={Object.entries(US_STATES).map(([k, v]) => [k, `${k} · ${v}`] as const)}
            />
          </Field>
          <Field label="Plan" hint="Seats can change later; the plan sets the ceiling.">
            <Select field value={plan} onChange={setPlan} options={PLANS.map((x) => [x, x] as const)} />
          </Field>
        </Fields>
        <div className="mt-4">
          <Btn disabled why="A workspace is created on the server, which is not connected yet, so nothing typed here is saved and no company is added.">Create the workspace</Btn>
        </div>
        </CardBody>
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
