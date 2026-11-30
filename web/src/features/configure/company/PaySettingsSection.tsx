import { Assumption, Banner } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { DetailRow } from '@/shared/ui/DetailList'
import { LATEST_PAY_MONTH } from '@/domain/payroll/payruns'
import { payTotals } from '@/domain/payroll/payroll'
import { PAY_WORDS, payParts } from '@/domain/payroll/payWords'
import { fyOf } from '@/domain/payroll/fiscalYear'
import { inr } from '@/domain/company/money'
import { now } from '@/shared/lib/clock'
import { setPayCfg, usePayCfg } from '@/domain/company/company'
import { useSession } from '@/domain/auth/SessionProvider'
import type { PayConfig } from '@/data/types'
import { useDraft, type DraftState } from '@/shared/hooks/useDraft'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { DraftBar } from '@/shared/ui/DraftBar'
import { Fault } from '@/shared/ui/Fault'
import { useUi } from '@/shared/ui/UiProvider'
import { Inline, Note } from '@/shared/ui/Layout'
import { Field, Fields } from '@/shared/ui/Form'
import { Select, Switch } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { RequireCap } from '@/shared/ui/RequireCap'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { stateOptions } from '@/shared/lib/indianStates'
import { ServerPayrollSettings } from './tabs/ServerPayrollSettings'

const WAGE_RULE = 50

type PayDraft = { [K in keyof PayConfig]: PayConfig[K] | string }

const NAMES: Partial<Record<keyof PayConfig, string>> = {
  basicPct: 'Basic',
  hraPctOfBasic: 'House rent allowance',
  vdaPct: 'Variable dearness allowance',
  gratuityPct: 'Gratuity set aside',
  pfPct: 'Provident fund',
  pfWageCeiling: 'PF wage ceiling',
  esiPct: 'ESI, employee share',
  esiGrossLimit: 'ESI gross limit',
  ptAmount: 'Professional tax',
  ptState: 'Professional tax state',
  payDay: 'Salary credit day',
}

function Num({ draft, k, label, unit, hint, money }: { draft: DraftState<PayDraft>; k: keyof PayConfig; label: string; unit?: string; hint?: string; money?: string }) {
  return (
    <Field label={label} hint={hint}>
      <Inline gap={8}>
        <Input field mono inputMode="decimal" className={money ? 'w-36' : 'w-24'} {...(draft.bad === k ? { 'aria-invalid': true } : {})} {...(money ? { prefix: money } : {})} value={String(draft.value[k])} onChange={(e) => draft.set(k, e.target.value)} />
        {unit ? <span className="text-13">{unit}</span> : null}
      </Inline>
    </Field>
  )
}

function PaySettings() {
  const { me } = useSession()
  const { toast } = useUi()
  const pay = usePayCfg()
  const draft = useDraft<PayDraft>(pay, (k, v) => setPayCfg(me, k, typeof v === 'boolean' ? v : String(v)), NAMES)
  const [fault, refuse] = useRefusal()
  const t = payTotals(LATEST_PAY_MONTH)
  const pfOnFull = t.list.reduce((a, x) => a + Math.round(((x.earn[0]?.[1] ?? 0) * pay.pfPct) / 100), 0)
  const gratuity = t.list.reduce((a, x) => a + x.st.grat, 0)
  const produced: [string, number][] = [
    ['Gross this month', t.gross],
    ['Taken off people’s pay', t.ded],
    [PAY_WORDS.paid, payParts(t).paid],
    ['Company’s PF', t.erpf],
    ['Company’s ESI', t.esiEr],
    ['Gratuity set aside', gratuity],
  ]

  return (
    <>
      <Assumption title={`Tax slabs are the new regime as notified for FY 2025-26 — it is now ${fyOf(now())}`}>
        <b>Have your provider confirm TDS before anyone is paid on these figures.</b>
      </Assumption>

      <SettingsSection title="Salary structure" sub="How a monthly salary is split. HR enters only the salary; every line below is worked out from it.">
        <Card padded>
          <Fields>
            <Num draft={draft} k="basicPct" label="Basic, as a share of the monthly salary" unit="%" hint="Labour codes: at least 50%." />
            <Num draft={draft} k="hraPctOfBasic" label="House rent allowance" unit="% of basic" />
            <Num draft={draft} k="vdaPct" label="Variable dearness allowance" unit="% of salary" hint="The rest becomes other allowance." />
            <Num draft={draft} k="gratuityPct" label="Gratuity set aside" unit="% of basic" hint="Set aside every month." />
          </Fields>
        </Card>
        {pay.basicPct < WAGE_RULE ? (
          <Banner tone="danger" title={`Basic is below the ${WAGE_RULE}% the labour codes require`} margin={0}>
            PF and gratuity are understated. Raise it before the next run.
          </Banner>
        ) : (
          <Banner tone="success" margin={0}>
            Basic at {pay.basicPct}% meets the {WAGE_RULE}% wage rule.
          </Banner>
        )}
      </SettingsSection>

      <SettingsSection title="Taken off by law" sub="Provident fund, ESI and professional tax.">
        <Card padded>
          <Fields>
            <Num draft={draft} k="pfPct" label="Provident fund" unit="% of wage" hint="The company pays the same again." />
            <Num draft={draft} k="pfWageCeiling" label="PF wage ceiling" money={pay.sym} hint="PF is worked out on basic and VDA up to this." />
            <Num draft={draft} k="esiPct" label="ESI, employee share" unit="%" />
            <Num draft={draft} k="esiGrossLimit" label="ESI applies up to a gross of" money={pay.sym} />
            <Num draft={draft} k="ptAmount" label="Professional tax" money={pay.sym} unit="a month" hint={`In ${pay.ptState}: ${pay.ptSlabs.map(([below, amount]) => `${inr(amount)} under ${inr(below)}`).join(", ")}, this from there up. Each person pays by the state they work in.`} />
            <Field label="Professional tax state">
              <Select field value={String(draft.value.ptState)} onChange={(v) => draft.set('ptState', v)} options={stateOptions(String(draft.value.ptState))} />
            </Field>
          </Fields>
        </Card>
        <Fault text={fault} />
        <Field
          layout="wrap"
          className="flex items-center gap-3 rounded-ctl border border-border px-3.5 py-3 text-sm"
          label={
            <span>
              <b>Pay provident fund on the full basic and VDA</b>
              <span className="block text-13">
                Off: only up to {inr(pay.pfWageCeiling)}. On, the company’s PF of {inr(t.erpf)} becomes about {inr(pfOnFull)} a month.
              </span>
            </span>
          }
        >
          <Switch
            field
            checked={pay.pfOnFullBasic}
            onChange={(on) => {
              if (refuse(setPayCfg(me, 'pfOnFullBasic', on))) toast({ title: on ? 'PF now on the full basic' : 'PF capped at the ceiling again', rec: 'Pay settings' })
            }}
          />
        </Field>
      </SettingsSection>

      <SettingsSection title="Paying people">
        <Card padded>
          <Fields>
            <Num draft={draft} k="payDay" label="Salary is credited on day" unit="of the next month" hint="A day from 1 to 28." />
          </Fields>
        </Card>
      </SettingsSection>

      <SettingsSection title="What these settings produce" sub={`${LATEST_PAY_MONTH}, across ${t.list.length} people, once saved.`}>
        <Card padded>
          {produced.map(([label, value]) => (
            <DetailRow key={label} label={label} value={<b className="font-mono tabular-nums">{inr(value)}</b>} />
          ))}
          <Note top={12}>A month already approved keeps the settings it was approved with.</Note>
        </Card>
      </SettingsSection>

      <DraftBar drafts={[draft]} onSaved={() => toast({ title: 'Pay settings saved' })} />
    </>
  )
}

export default function PaySettingsSection() {
  const book = usePayrollBook()
  const seed = (
    <RequireCap cap="pricing" words="change pay settings">
      <PaySettings />
    </RequireCap>
  )
  return (
    <RequireCap cap="people">
      <ServerScreen title="Pay settings" needs={['payroll.view']} connected={book.server} server={<ServerPayrollSettings />} seed={seed} />
    </RequireCap>
  )
}
