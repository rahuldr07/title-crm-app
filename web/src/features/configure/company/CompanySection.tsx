import { useState, type ReactNode } from 'react'
import { Refusal } from '@/shared/lib/refusal'
import { useVariant } from '@/shared/lib/appearance'
import { RequireCap } from '@/shared/ui/RequireCap'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Field, Fields, ReadOnly } from '@/shared/ui/Form'
import { Select } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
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

const PlanBox = ({ reference, children }: { reference: boolean; children: ReactNode }) =>
  reference ? <div className="grid justify-items-start gap-2 rounded-card border border-border bg-surface2 p-3">{children}</div> : <>{children}</>

function Company() {
  const reference = useVariant() === 'reference'
  const { me, identity, tenant } = useSession()
  const plan = tenant.plan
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
        ? `${files.some((f) => f.name.startsWith('orders-')) ? 'Orders and clients' : 'Clients'} with their fees, staff, ${files.some((f) => f.name.startsWith('invoices-')) ? 'invoices ' : ''}and county coverage, one CSV each.`
        : `${files.some((f) => f.name.startsWith('orders-')) ? 'Orders, clients' : 'Clients'}, staff and county coverage, one CSV each, without fees: those need permission to see pricing.`,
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
        <Banner tone="info" title={`${left} setup step${left === 1 ? '' : 's'} need${left === 1 ? 's' : ''} ${reference ? 'attention' : 'a look'}`} action={
          <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/settings/$section', params: { section: 'setup' } })}>
            {reference ? 'Open setup checklist' : 'Open the setup checklist'}
          </Btn>
        } {...(reference ? { children: 'Review your workspace setup.' } : {})} />
      ) : null}
      <SettingsSection title="Company">
        <Card padded>
          <Fault text={fault} />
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
            <Field label="Operating timezone">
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
                  {reference ? 'Example: ' : 'Today reads '}<b className="font-mono tabular-nums">{fmtDate(now())}</b>{reference ? null : '.'}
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
              <PlanBox reference={reference}>
              <ReadOnly>{plan || 'Not on the server yet'}</ReadOnly>
              {over > 0 ? (
                <div className="grid justify-items-start gap-2">
                  <div className="tf-error">
                    {active} active people on a {seats}-seat plan, {over} over.
                  </div>
                  <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/people' })}>
                    Review active staff
                  </Btn>
                </div>
              ) : null}
              </PlanBox>
            </Field>
          </Fields>
        </Card>
      </SettingsSection>
      <SettingsSection title="Your data">
        <Card padded>
          <List>
            <ListItem
              icon="↓"
              title="Export everything"
              detail={
                pricing
                  ? 'CSVs of orders, clients, staff, coverage and invoices. No documents or quality history.'
                  : 'CSVs of orders, clients, staff and coverage. No fees or invoices.'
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
          </List>
        </Card>
      </SettingsSection>
      <SettingsSection title="Close the workspace" sub="Removes access for everyone. Export first.">
        <Card padded>
          <List>
            <ListItem
              icon={<span className="text-danger-text">⚠</span>}
              title="Close this workspace"
              detail="Every user loses access at once, and there is nothing to come back to."
              right={
                <Btn variant="destructive" size="sm" onClick={confirmClose}>
                  {reference ? 'Close workspace' : 'Close'}
                </Btn>
              }
            />
          </List>
        </Card>
      </SettingsSection>
    </>
  )
}

export default function CompanySection() {
  return (
    <RequireCap cap="people">
      <Company />
    </RequireCap>
  )
}
