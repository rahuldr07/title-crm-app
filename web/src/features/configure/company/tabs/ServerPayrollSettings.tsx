import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useState } from 'react'
import { Assumption, Banner } from '@/shared/ui/Banner'
import { Sections } from '@/shared/ui/Sections'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Checkbox, Input, Select } from '@/shared/ui/Controls'
import { DetailRow } from '@/shared/ui/DetailList'
import { Field, Fields } from '@/shared/ui/Form'
import { List, ListItem } from '@/shared/ui/List'
import { Inline, Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { istDay } from '@/shared/lib/ist'
import { wallNow } from '@/shared/lib/clock'
import { payrollRefusal, usePayrollBook } from '@/domain/payroll/payrollBook'
import { changeText, defaultStructure, monthName, previewBody, rupees, settingsBody, settingsInput, settingsProblem, structureBody, type SettingsInput } from '@/domain/payroll/payroll.map'
import { usePayrollRates, usePayrollSettings, usePayrollStructures, usePayrollWritesPending, useSettingsPreview } from '@/domain/payroll/usePayrollServer'
import { usePayrollWrites } from '@/shared/editors/usePayrollWrites'
import type { WireSettings, WireStructure } from '@/domain/payroll/payroll.api'
import { blockedBy } from '@/shared/lib/buttonProps'

const SECTIONS = [
  ['spay-salary', 'Salary structure'],
  ['spay-month', 'How the month is counted'],
  ['spay-change', 'What would change'],
] as const

const RATES_SECTION = ['spay-rates', 'Statutory rates'] as const

function Form({ settings, base }: { settings: WireSettings; base: WireStructure | undefined }) {
  const book = usePayrollBook()
  const writes = usePayrollWrites()
  const busy = usePayrollWritesPending()
  const { toast } = useUi()
  const [v, setV] = useState<SettingsInput>(settingsInput(settings, base))
  const [fault, setFault] = useState<string | null>(null)
  const set = <K extends keyof SettingsInput>(k: K, x: SettingsInput[K]) => setV((p) => ({ ...p, [k]: x }))
  const problem = settingsProblem(v)
  const preview = useSettingsPreview(problem || !book.caps.manage ? null : previewBody(v, settings.version))
  const text = (k: keyof SettingsInput, label: string, hint?: string, mono = true) => (
    <Field label={label} {...(hint ? { hint } : {})}>
      <Input field label={label} mono={mono} value={String(v[k])} onChange={(e) => set(k, e.target.value as never)} />
    </Field>
  )

  const save = async () => {
    const refused = payrollRefusal(book, 'Changing payroll settings', 'manage')
    if (refused) return setFault(refused)
    if (problem) return setFault(problem)
    setFault(null)
    const first = await writes.settings(settingsBody(v, settings.version))
    if (first.error) return setFault(first.error)
    const second = await writes.structure(structureBody(v, istDay(wallNow())))
    if (second.error) return setFault(second.error)
    toast({ title: 'Payroll settings saved' })
  }

  const p = preview.data
  return (
    <>
      {fault ? (
        <div role="alert">
          <Banner tone="danger" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      <Card id="spay-salary">
        <CardHead title="Salary structure" />
        <CardBody>
          <Fields>
            {text('basicPct', 'Basic as a share of CTC (%)', 'The labour codes require at least 50%. The server lifts basic to the floor and says so on the payslip.')}
            {text('hraPct', 'House rent allowance (% of basic)', 'The balance of the package becomes special allowance.')}
            {text('gratuityPct', 'Gratuity provision (% of basic)', 'Set aside monthly against the eventual payout.')}
            {text('salaryCreditDay', 'Salary credited on day', 'Day of the following month. Stated on the payslip.')}
          </Fields>
          <Field label="Contribute PF on the full basic" layout="wrap" className="mt-3 flex items-center gap-2.5">
            <Checkbox field checked={v.pfOnFullBasic} onChange={(e) => set('pfOnFullBasic', e.target.checked)} />
          </Field>
        </CardBody>
      </Card>

      <Card id="spay-month">
        <CardHead title="How the month is counted" />
        <CardBody>
          <Fields>
            {text('state', 'Professional tax state', 'Shown on every payslip, so it should say the state you actually pay in.', false)}
            <Field label="Days basis">
              <Select field label="Days basis" value={v.daysBasis} onChange={(x) => set('daysBasis', x)} options={[['calendar', 'Days in the calendar month'], ['fixed', 'A fixed number of days']] as const} />
            </Field>
            {text('fixedDays', 'Fixed days', 'Used when the basis is a fixed number, 20 to 31.')}
            <Field label="Overtime is paid on">
              <Select field label="Overtime is paid on" value={v.overtimeBase} onChange={(x) => set('overtimeBase', x)} options={[['gross', 'Gross pay'], ['basic', 'Basic only']] as const} />
            </Field>
            {text('standardDayMinutes', 'Standard day (minutes)', 'Overtime starts after this much work in a day.')}
            {text('encashmentDivisor', 'Leave encashment divisor', 'Days a month is divided into to price one day of leave.')}
          </Fields>
          <Field label="Encash unused leave when someone leaves" layout="wrap" className="mt-3 flex items-center gap-2.5">
            <Checkbox field checked={v.encashLeave} onChange={(e) => set('encashLeave', e.target.checked)} />
          </Field>
        </CardBody>
      </Card>

      <Card id="spay-change">
        <CardHead title={`What these settings would change${p ? `, ${monthName(p.month)}` : ''}`} />
        <CardBody>
          {problem ? (
            <Note margin={0}>{problem}</Note>
          ) : !book.caps.manage ? (
            <Note margin={0}>Previewing a change needs permission to run payroll.</Note>
          ) : preview.isError ? (
            <Note margin={0}>The server could not work the preview out. {preview.error instanceof Error ? preview.error.message : ''}</Note>
          ) : p ? (
            <>
              <DetailRow label="Net payable now" value={<b className="font-mono tabular-nums">{rupees(p.before.net)}</b>} />
              <DetailRow label="Net payable with these settings" value={<b className="font-mono tabular-nums">{rupees(p.after.net)}</b>} />
              <DetailRow label="Change in net pay" value={<b className="font-mono tabular-nums">{changeText(p.net_change)}</b>} />
              <DetailRow label="Change in cost to the company" value={<b className="font-mono tabular-nums">{changeText(p.cost_change)}</b>} />
              <Note top={12}>
                Worked out by the server across {p.people.length} {p.people.length === 1 ? 'person' : 'people'} for {monthName(p.month)}, using the same rules as a real run. Saving does not touch a run that is already approved.
              </Note>
            </>
          ) : (
            <Note margin={0}>Working out the difference.</Note>
          )}
          <Inline gap={8} className="mt-3.5">
            <Btn busy={busy} {...blockedBy(problem)} onClick={() => void save()}>
              Save settings
            </Btn>
          </Inline>
        </CardBody>
      </Card>
    </>
  )
}

const waitingRates = <R extends { in_force: boolean; confirm_with_ca: boolean }>(rows: readonly R[] | undefined) => (rows ?? []).filter((r) => r.in_force && r.confirm_with_ca)

function Rates() {
  const book = usePayrollBook()
  const writes = usePayrollWrites()
  const { toast } = useUi()
  const [fault, refuse] = useRefusal()
  const q = usePayrollRates(book.caps.view)
  const waiting = waitingRates(q.data)
  if (!waiting.length) return null
  return (
    <Card id="spay-rates">
      <CardHead title="Statutory rates to confirm" />
      <CardBody>
        <Fault text={fault} />
        <List>
          {waiting.map((r) => (
            <ListItem
              key={r.id}
              title={`${r.kind}${r.state_name ? ` — ${r.state_name}` : ''}`}
              detail={`In force from ${r.effective_on}. ${r.source_note}`}
              right={
                <Btn
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (!refuse(payrollRefusal(book, 'Confirming a rate', 'manage'))) return
                    void writes.confirmRate(r.id).then((out) => {
                      if (out.error) return void refuse(out.error)
                      toast({ title: 'Rate confirmed', rec: `${r.kind}${r.state_name ? ` — ${r.state_name}` : ''}` })
                    })
                  }}
                >
                  Confirm
                </Btn>
              }
            />
          ))}
        </List>
        <Note top={10}>These rates were set up as defaults. Have your accountant confirm each one before anyone is paid on it.</Note>
      </CardBody>
    </Card>
  )
}

export function ServerPayrollSettings() {
  const book = usePayrollBook()
  const settings = usePayrollSettings(book.caps.view)
  const structures = usePayrollStructures(book.caps.view)
  const rates = usePayrollRates(book.caps.view)
  if (settings.isError || structures.isError) {
    return (
      <Banner tone="danger" title="Payroll settings could not be read from the server">
        Reload to try again.
      </Banner>
    )
  }
  if (!settings.data || !structures.data) return <Note top={12}>Loading payroll settings from the server.</Note>
  const base = defaultStructure(structures.data, istDay(wallNow()))
  return (
    <>
      <div className="text-13 max-w-[70ch] pb-4">One set of rules, applied to every payslip. The server works out each figure, so the preview below is exactly what a run would produce.</div>
      <Sections items={waitingRates(rates.data).length ? [...SECTIONS, RATES_SECTION] : SECTIONS}>
        <Form key={`${settings.data.version}-${base?.id ?? 'none'}-${base?.effective_on ?? ''}`} settings={settings.data} base={base} />
        <Rates />
      </Sections>
      <Assumption title="Tax slabs and statutory rates come from the rate tables">
        Each rate has a source note and a confirmation. <b>Have your provider confirm before anyone is paid on these figures.</b>
      </Assumption>
    </>
  )
}
