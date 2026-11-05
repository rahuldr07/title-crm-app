import { Assumption, Banner, Empty } from '@/shared/ui/Banner'
import { Card, Label } from '@/shared/ui/Card'
import { DetailRow } from '@/shared/ui/DetailList'
import { LATEST_PAY_MONTH } from '@/domain/payroll/payruns'
import { payTotals } from '@/domain/payroll/payroll'
import { fyOf } from '@/domain/payroll/fiscalYear'
import { inr } from '@/domain/company/money'
import { now } from '@/shared/lib/clock'
import { setPayCfg, usePayCfg } from '@/domain/company/company'
import { useSession } from '@/domain/auth/SessionProvider'
import type { PayConfig } from '@/data/types'
import { useDraft, type DraftState } from '@/shared/hooks/useDraft'
import { DraftBar } from '@/shared/ui/DraftBar'
import { useUi } from '@/shared/ui/UiProvider'
import { Inline, Note } from '@/shared/ui/Layout'
import { Field, Fields } from '@/shared/ui/Form'
import { Input, Select, Switch } from '@/shared/ui/Controls'
import { stateOptions } from '@/features/configure/company/indianStates'
import { List, ListItem } from '@/shared/ui/List'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { ServerPayrollSettings } from './ServerPayrollSettings'

const WAGE_RULE = 50

type PayDraft = { [K in keyof PayConfig]: PayConfig[K] | string }

function Num({
  draft,
  k,
  label,
  hint,
  suffix,
  value,
  width = 120,
  min,
  max,
}: {
  draft: DraftState<PayDraft>
  k: keyof PayConfig
  label: string
  hint: string
  suffix?: string
  value: number
  width?: number
  min?: number
  max?: number
}) {
  const shown = draft.value[k]
  return (
    <Field label={label} id={`pc-${k}`} hint={hint}>
      <Inline gap={8}>
        <Input
          field
          mono
          type="number"
          step="any"
          min={min}
          max={max}
          style={{ width }}
          value={String(shown)}
          onChange={(e) => draft.set(k, e.target.value === String(value) ? value : e.target.value)}
        />
        {suffix ? (
          <span className="text-13">
            {suffix}
          </span>
        ) : null}
      </Inline>
    </Field>
  )
}

export function PayrollTab() {
  const { can } = useSession()
  const book = usePayrollBook()
  return <ServerScreen title="Payroll settings" needs={['payroll.view']} connected={book.server} server={<ServerPayrollSettings />} seed={<SeedPayrollTab can={can} />} />
}

function SeedPayrollTab({ can }: { can: (k: string) => boolean }) {
  if (!can('pricing'))
    return (
      <Card>
        <Empty icon="⊘">
          Payroll settings decide every salary, and show what this month’s payroll comes to, so only people
          who can see pricing and invoices can open them, as with the payroll register. Ask a
          company admin for access if you need them.
        </Empty>
      </Card>
    )
  return <PayrollSettings />
}

function PayrollSettings() {
  const { me } = useSession()
  const { toast } = useUi()
  const pay = usePayCfg()
  const draft = useDraft<PayDraft>(pay, (k, v) => setPayCfg(me, k, typeof v === 'boolean' ? v : String(v)))
  const month = LATEST_PAY_MONTH
  const t = payTotals(month)

  const pfOnFull = t.list.reduce((a, x) => a + Math.round(((x.earn[0]?.[1] ?? 0) * pay.pfPct) / 100), 0)
  const gratuity = t.list.reduce((a, x) => a + x.st.grat, 0)

  const produced: [string, number][] = [
    ['Gross this month', t.gross],
    ['Employee deductions', t.ded],
    ['Net payable', t.net],
    ['Employer PF', t.erpf],
    ['Employer ESI', t.esiEr],
    ['Gratuity provisioned', gratuity],
  ]

  return (
    <>
      <Note bottom={16}>
        One set of rules, applied to every payslip. Change a number here and the whole register
        moves — nothing is stored per person except the CTC.
      </Note>

      <Assumption title={`Tax slabs are the new regime as notified for FY 2025-26 — it is now ${fyOf(now())}`}>
        If the slabs changed for the current year, the TDS here is out by the difference. Real TDS
        also depends on declarations, other income and prior employment. <b>Have your provider
        confirm before anyone is paid on these figures.</b>
      </Assumption>

      <div className="grid items-start gap-5 min-[1081px]:grid-cols-2">
        <div>
          <Card padded>
            <Label>Salary structure</Label>
            <Fields>
              <Num
                k="basicPct"
                label="Basic as a share of CTC"
                suffix="%"
                draft={draft}
                value={pay.basicPct}
                hint="The labour codes require at least 50%. Below that the structure is not compliant, and PF and gratuity are understated."
              />
              <Num
                k="hraPctOfBasic"
                label="House rent allowance"
                suffix="% of basic"
                draft={draft}
                value={pay.hraPctOfBasic}
                hint="A share of basic. The balance of the package becomes special allowance."
              />
              <Num
                k="gratuityPct"
                label="Gratuity provision"
                suffix="% of basic"
                draft={draft}
                value={pay.gratuityPct}
                hint="Set aside monthly against the eventual payout, rather than found at exit."
              />
            </Fields>
          </Card>

          {pay.basicPct < WAGE_RULE ? (
            <Banner
              tone="danger"
              title={`Basic is below the ${WAGE_RULE}% the labour codes require`}
              top={12}
            >
              Every payslip produced at this setting understates PF and gratuity. Raise it before the
              next run.
            </Banner>
          ) : (
            <Banner tone="success" top={12}>
              Basic at {pay.basicPct}% meets the {WAGE_RULE}% wage rule.
            </Banner>
          )}
        </div>

        <div>
          <Card padded>
            <Label>Statutory</Label>
            <Fields>
              <Num
                k="pfPct"
                label="Provident fund"
                suffix="% of wage"
                draft={draft}
                value={pay.pfPct}
                hint="Employee contributes this; the company matches it."
              />
              <Num
                k="pfWageCeiling"
                label="PF wage ceiling"
                suffix={pay.sym}
                draft={draft}
                value={pay.pfWageCeiling}
                hint="PF is calculated on basic up to this figure unless you contribute on the full basic."
              />
              <Num
                k="esiPct"
                label="ESI employee share"
                suffix="%"
                draft={draft}
                value={pay.esiPct}
                hint="Applies only below the gross limit beside it."
              />
              <Num
                k="esiGrossLimit"
                label="ESI gross limit"
                suffix={pay.sym}
                draft={draft}
                value={pay.esiGrossLimit}
                hint="Statutory. Anyone above it is out of ESI entirely."
              />
              <Num
                k="ptAmount"
                label="Professional tax"
                suffix={`${pay.sym} a month`}
                draft={draft}
                value={pay.ptAmount}
                hint="A state levy. Two offices in two states means two figures."
              />
            </Fields>
          </Card>

          <div className="mt-3">
            <List>
              <ListItem
                title="Contribute PF on the full basic"
                detail={`Rather than capping at the ${inr(pay.pfWageCeiling)} wage. More generous, and more expensive — ${inr(t.erpf)} becomes roughly ${inr(pfOnFull)} a month.`}
                right={
                  <Switch
                    label="Contribute PF on the full basic"
                    checked={draft.value.pfOnFullBasic === true}
                    onChange={(on) => draft.set('pfOnFullBasic', on === pay.pfOnFullBasic ? pay.pfOnFullBasic : on)}
                  />
                }
              />
            </List>
          </div>
        </div>
      </div>

      <div className="mt-4 grid items-start gap-5 min-[1081px]:grid-cols-2">
        <Card padded>
          <Label>Where the state levy applies</Label>
          <Fields>
            <Field label="Professional tax state" hint="Shown on every payslip, so it should say the state you actually pay in.">
              <Select
                field
                id="pc-ptState"
                value={String(draft.value.ptState)}
                onChange={(v) => draft.set('ptState', v)}
                options={stateOptions(String(draft.value.ptState))}
              />
            </Field>
            <Num
              k="payDay"
              label="Salary credited on"
              draft={draft}
              value={pay.payDay}
              width={90}
              min={1}
              max={28}
              hint="Day of the following month. Stated on the payslip so nobody has to ask."
            />
          </Fields>
        </Card>

        <Card padded>
          <Label>What the current settings produce</Label>
          {produced.map(([label, value]) => (
            <DetailRow key={label} label={label} value={<b className="font-mono tabular-nums">{inr(value)}</b>} />
          ))}
          <Note top={12}>
            Recomputed once you save the settings above, across all {t.list.length} people. If a
            change here looks wrong, it will look wrong on {t.list.length} payslips.
          </Note>
        </Card>
      </div>

      <DraftBar drafts={[draft]} onSaved={() => toast({ title: 'Payroll settings saved' })} />
    </>
  )
}
