import { useState } from 'react'
import { Refusal } from '@/shared/lib/refusal'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Field, Fields, ReadOnly } from '@/shared/ui/Form'
import { Input, Select } from '@/shared/ui/Controls'
import { List, ListItem } from '@/shared/ui/List'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { setDateFormat, setProfile, useProfile } from '@/domain/company/company'
import { useStaff } from '@/domain/people/roster'
import { fmtDate, type DateFormat } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { exportEverything } from '@/features/configure/company/exportAll'
import { useSession } from '@/domain/auth/SessionProvider'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Fault } from '@/shared/ui/Fault'
import { US_STATES } from '@/data/catalog'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { setupSteps } from '@/domain/company/setup'
import { useProducts } from '@/domain/clients/clientBook'
import { useStoreSlice } from '@/shared/lib/store'
import { companyStore } from '@/domain/company/companyStore'

const TIMEZONES = ['India Standard Time', 'Eastern', 'Central']

export function CompanyTab({ plan }: { plan: string }) {
  const { me, identity } = useSession()
  const [fault, refuse] = useRefusal()
  const [nameError, setNameError] = useState<string | null>(null)
  const held = useProfile()
  const profile = identity ? { ...held, name: identity.company_name } : held
  const staff = useStaff()
  const seats = Number(/(\d+)\s*seats?/i.exec(plan)?.[1] ?? 0)
  const active = staff.filter((p) => p.active !== false).length
  const over = seats ? active - seats : 0
  const { toast } = useUi()
  const ask = useConfirm()
  const navigate = useGo()
  const fmt = profile.dateFormat
  const { can } = useSession()
  const pricing = can('pricing')

  const products = useProducts()
  useStoreSlice(companyStore, (c) => c)
  const left = setupSteps(products).filter((x) => !x.done).length
  const changeFormat = (v: DateFormat) => refuse(setDateFormat(me, v))

  const runExport = () => {
    const files = exportEverything(pricing)
    toast({
      title: 'Files saved',
      rec: `${files.length} files`,
      text: pricing
        ? `Orders and clients with their fees, staff, ${files.some((f) => f.name.startsWith('invoices-')) ? 'invoices ' : ''}and county coverage, one CSV each.`
        : 'Orders, clients, staff and county coverage, one CSV each, without fees: those need permission to see pricing.',
    })
    return files
  }

  const confirmClose = () =>
    ask({
      intent: 'loss',
      title: `Close ${profile.name}?`,
      body: `Every user in ${profile.name} loses access immediately. Export first. Once this is done there is nothing to come back to.`,
      confirm: 'Close the workspace',
      cancel: 'Keep the workspace',
      typeToConfirm: profile.name,
      onConfirm: () => {
        throw new Refusal('Closing a workspace needs the server, which is not connected yet. Access cannot be revoked from here, and this dialog will not pretend it was.')
      },
    })

  return (
    <>
    {left ? (
      <Banner tone="info" margin="0 0 16px" title={`${left} setup step${left === 1 ? '' : 's'} need${left === 1 ? 's' : ''} a look`}>
        <span className="text-13">
          Each one changes what the rest of the product does.{' '}
          <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/onboard' })}>
            Open the setup checklist
          </Btn>
        </span>
      </Banner>
    ) : null}
    <div className="grid items-start gap-5 min-[1081px]:grid-cols-2">
      <Card padded>
        <Fault text={fault} />
        <Label>Company</Label>
        <Fields>
          <Field label="Name" error={nameError}>
            <Input
              field
              id="co-n"
              defaultValue={profile.name}
              readOnly={identity !== null}
              key={`n-${profile.name}`}
              onBlur={(e) => {
                const blank = !e.target.value.trim()
                setNameError(blank ? 'The company needs a name. The one on file is kept until you type another.' : null)
                if (!blank) refuse(setProfile(me, 'name', e.target.value))
              }}
            />
          </Field>
          <Field label="Home state">
            <Select
              field
              id="co-s"
              value={profile.state}
              onChange={(v) => refuse(setProfile(me, 'state', v))}
              options={Object.entries(US_STATES).map(([k, v]) => [k, `${k} — ${v}`] as const)}
            />
          </Field>
          <Field label="Operating timezone" hint="Where your team sits. Client deadlines are set under Turnaround & SLA.">
            <Select
              field
              id="co-tz"
              value={profile.tz}
              onChange={(v) => refuse(setProfile(me, 'tz', v))}
              options={TIMEZONES.map((x) => [x, x] as const)}
            />
          </Field>
          <Field
            label="Date format"
            hint={
              <>
                Every screen and export — today reads <b className="font-mono tabular-nums">{fmtDate(now())}</b>.
              </>
            }
          >
            <Select<DateFormat>
              field
              id="co-df"
              value={fmt}
              onChange={changeFormat}
              options={[
                ['MM/DD/YYYY', 'MM/DD/YYYY (US)'],
                ['DD/MM/YYYY', 'DD/MM/YYYY'],
              ]}
            />
          </Field>
          <Field label="Plan" as="text">
            <ReadOnly>{plan || 'Not on the server yet'}</ReadOnly>
            {over > 0 ? (
              <div className="grid justify-items-start gap-2">
                <div className="tf-error">
                  {active} active people on a {seats}-seat plan, {over} over.
                </div>
                <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/company', search: { tab: 'Staff' } })}>
                  Review active staff
                </Btn>
              </div>
            ) : null}
          </Field>
        </Fields>
      </Card>

      <Card padded>
        <Label>Your data</Label>
        <List>
          <ListItem
            icon="↓"
            title="Export everything"
            detail={
              pricing
                ? 'One CSV each for orders and clients with their fees, staff and county coverage, plus invoices while they are kept on this device. Documents and quality history are not included.'
                : 'One CSV each for orders, clients, staff and county coverage. Fees and invoices are left out: those need permission to see pricing.'
            }
            right={
              <Btn
                variant="outline"
                size="sm"
                disabled={!can('company.export')}
                why="Exporting all company data is for the owner: it needs permission to export all company data."
                onClick={runExport}
              >
                Export
              </Btn>
            }
          />
          <ListItem
            icon={<span className="text-destructive-strong">⚠</span>}
            title="Close this workspace"
            detail="This removes access for everyone. Export first."
            right={
              <Btn variant="destructive" size="sm" onClick={confirmClose}>
                Close
              </Btn>
            }
          />
        </List>
      </Card>
    </div>
    </>
  )
}
