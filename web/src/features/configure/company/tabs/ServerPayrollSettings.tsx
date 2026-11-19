import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Assumption, Banner } from '@/shared/ui/Banner'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { DraftBar } from '@/shared/ui/DraftBar'
import { useServerDraft } from '@/shared/hooks/useDraft'
import { useSession } from '@/domain/auth/SessionProvider'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Input, Select, Switch } from '@/shared/ui/Controls'
import { DetailRow } from '@/shared/ui/DetailList'
import { Field, Fields } from '@/shared/ui/Form'
import { List, ListItem } from '@/shared/ui/List'
import { Inline, Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { istDay } from '@/shared/lib/ist'
import { wallNow } from '@/shared/lib/clock'
import { payrollRefusal, usePayrollBook } from '@/domain/payroll/payrollBook'
import { changeText, defaultStructure, monthName, previewBody, rupees, settingsBody, settingsInput, settingsProblem, structureBody, type SettingsInput } from '@/domain/payroll/payroll.map'
import { usePayrollRates, usePayrollSettings, usePayrollStructures, useSettingsPreview } from '@/domain/payroll/usePayrollServer'
import { usePayrollWrites } from '@/shared/editors/usePayrollWrites'
import type { WireSettings, WireStructure } from '@/domain/payroll/payroll.api'

const FIELDS: Record<'salary' | 'month', [keyof SettingsInput, string, string, string?][]> = {
  salary: [
    ['basicPct', 'Basic, as a share of the yearly cost', '%', 'Labour codes: at least 50%. The server lifts basic to the floor and says so on the payslip.'],
    ['hraPct', 'House rent allowance', '% of basic', 'The rest of the package becomes special allowance.'],
    ['gratuityPct', 'Gratuity set aside', '% of basic', 'Set aside every month against the payout.'],
  ],
  month: [
    ['fixedDays', 'Fixed days in a month', 'days', 'Used when the month is a fixed number of days, 20 to 31.'],
    ['standardDayMinutes', 'A working day', 'minutes', 'Overtime starts after this much work in a day.'],
    ['encashmentDivisor', 'Leave paid out at a month divided by', 'days', 'Prices one day of unused leave.'],
  ],
}

function PayForm({ settings, base }: { settings: WireSettings; base: WireStructure | undefined }) {
  const { can } = useSession()
  const book = usePayrollBook()
  const writes = usePayrollWrites()
  const { toast } = useUi()
  const [fault, refuse] = useRefusal()
  const saved = settingsInput(settings, base)
  const refused = payrollRefusal(book, 'Changing payroll settings', 'manage')
  const send = async (v: SettingsInput): Promise<string | null> => {
    const no = refused ?? settingsProblem(v) ?? (await writes.settings(settingsBody(v, settings.version))).error
    return no ?? (await writes.structure(structureBody(v, istDay(wallNow())))).error
  }
  const draft = useServerDraft(saved, send, () => toast({ title: 'Pay settings saved', rec: 'Pay settings' }))
  const v = draft.value
  const problem = settingsProblem(v)
  const preview = useSettingsPreview(problem || !book.caps.manage || !can('pricing') ? null : previewBody(v, settings.version))
  const p = preview.data
  const field = ([k, label, unit, hint]: [keyof SettingsInput, string, string, string?]) => (
    <Field key={k} label={label} {...(hint ? { hint } : {})}>
      <Inline gap={8}>
        <Input field mono inputMode="decimal" className="w-24" value={String(v[k])} onChange={(e) => draft.set(k, e.target.value)} />
        <span className="text-13">{unit}</span>
      </Inline>
    </Field>
  )
  const toggle = (k: 'pfOnFullBasic' | 'encashLeave', label: string) => (
    <Field layout="wrap" className="flex items-center gap-3 rounded-ctl border border-border px-3.5 py-3 text-sm" label={<b>{label}</b>}>
      <Switch
        field
        checked={saved[k]}
        onChange={(on) =>
          void send({ ...saved, [k]: on }).then((no) => {
            if (refuse(no)) toast({ title: `${label}: ${on ? 'on' : 'off'}`, rec: 'Pay settings' })
          })
        }
      />
    </Field>
  )

  return (
    <>
      <SettingsSection title="Salary structure" sub="One set of rules, applied to every payslip.">
        <Card padded>
          <Fields>
            {FIELDS.salary.map(field)}
            {field(['salaryCreditDay', 'Salary is credited on day', 'of the next month', 'Stated on the payslip.'])}
          </Fields>
        </Card>
        <Fault text={fault} />
        {toggle('pfOnFullBasic', 'Pay provident fund on the full basic')}
      </SettingsSection>

      <SettingsSection title="How the month is counted">
        <Card padded>
          <Fields>
            <Field label="Professional tax state" hint="Shown on every payslip, so it should name the state you pay in.">
              <Input field value={v.state} onChange={(e) => draft.set('state', e.target.value)} />
            </Field>
            <Field label="Days counted in a month">
              <Select field value={v.daysBasis} onChange={(x) => draft.set('daysBasis', x)} options={[['calendar', 'Calendar days'], ['fixed', 'A fixed number of days']] as const} />
            </Field>
            <Field label="Overtime is paid on">
              <Select field value={v.overtimeBase} onChange={(x) => draft.set('overtimeBase', x)} options={[['gross', 'Gross pay'], ['basic', 'Basic pay']] as const} />
            </Field>
            {FIELDS.month.map(field)}
          </Fields>
        </Card>
        {toggle('encashLeave', 'Pay out unused leave when someone leaves')}
      </SettingsSection>

      {can('pricing') ? (
        <SettingsSection title={`What these settings would change${p ? `, ${monthName(p.month)}` : ''}`} sub="Worked out by the server with the same rules as a real run. A run already approved is not touched.">
          <Card padded>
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
                <Note top={12}>Across {p.people.length} {p.people.length === 1 ? 'person' : 'people'}.</Note>
              </>
            ) : (
              <Note margin={0}>Working out the difference.</Note>
            )}
          </Card>
        </SettingsSection>
      ) : null}
      <DraftBar drafts={[draft]} busy={draft.saving} />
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
    <SettingsSection title="Rates to confirm" sub="These rates were set up as defaults. Have your accountant confirm each one before anyone is paid on it.">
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
    </SettingsSection>
  )
}

export function ServerPayrollSettings() {
  const book = usePayrollBook()
  const settings = usePayrollSettings(book.caps.view)
  const structures = usePayrollStructures(book.caps.view)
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
      <PayForm key={`${settings.data.version}-${base?.id ?? 'none'}-${base?.effective_on ?? ''}`} settings={settings.data} base={base} />
      <Rates />
      <Assumption title="Tax slabs and statutory rates come from the rate tables">
        Each rate has a source note and a confirmation. <b>Have your provider confirm before anyone is paid on these figures.</b>
      </Assumption>
    </>
  )
}
