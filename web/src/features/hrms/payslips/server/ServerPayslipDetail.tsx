import { useParams, useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { useSession } from '@/domain/auth/SessionProvider'
import { Assumption, Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Field, Fields, ReadOnly } from '@/shared/ui/Form'
import { Inline, Note } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { dayFacts, monthName, rupees, warningsText, whyFigures } from '@/domain/payroll/payroll.map'
import { useMyPayslip, useRunPayslip } from '@/domain/payroll/usePayrollServer'
import type { WireLine } from '@/domain/payroll/payroll.api'
import { downloadPayslip } from './downloads'
import { Money, NetPay, Reasons, SPLIT, Total } from '@/features/hrms/payslips/detail/PayslipParts'

const Pay = ({ label, value, tone }: { label: string; value: string; tone?: 'warn' | 'ok' }) => <Money label={label} value={rupees(value)} tone={tone} />

const Sum = ({ label, value, tone }: { label: string; value: string; tone?: 'warn' | 'ok' }) => <Total label={label} value={rupees(value)} tone={tone} />

const Lines = ({ list, tone }: { list: readonly WireLine[]; tone?: 'warn' | 'ok' }) => (
  <>
    {list.map((l, i) => (
      <Pay key={`${l.code}-${i}`} label={l.label} value={l.amount} {...(tone ? { tone } : {})} />
    ))}
  </>
)

export function ServerPayslipDetail() {
  const { personId } = useParams({ from: '/payslips/$personId' })
  const { m } = useSearch({ from: '/payslips/$personId' })
  const go = useGo()
  const book = usePayrollBook()
  const { tenant } = useSession()
  const { toast } = useUi()
  const own = personId === 'me' || !book.caps.view
  const month = m ?? ''
  const run = book.runs.find((r) => r.month === month) ?? book.runs.find((r) => r.status === 'published')
  const mine = book.mine.find((x) => x.month === month) ?? book.mine[0]
  const team = useRunPayslip(own ? undefined : run?.id, own ? undefined : personId)
  const self = useMyPayslip(own ? mine?.payslip_id : undefined)
  const q = own ? self : team
  const parent = own ? { to: '/mypay', label: 'My payslips' } : { to: '/payroll', label: 'Payroll' }

  if (q.isError) {
    return (
      <>
        <PageHead parent={parent} title="Payslip" />
        <Banner tone="danger" title="This payslip could not be read from the server">
          {q.error instanceof Error ? q.error.message : 'Reload to try again.'}
        </Banner>
      </>
    )
  }
  const p = q.data
  if (!p) {
    const nothing = own ? !mine : !run
    return (
      <>
        <PageHead parent={parent} title={nothing ? 'No payslip yet' : 'Payslip'} />
        <Note top={12}>{nothing ? 'Nothing has been published for this month, so there is no payslip to show.' : 'Loading the payslip from the server.'}</Note>
      </>
    )
  }

  const facts: [string, string][] = [['Name', p.name], ['Employee ID', p.employee_code ?? '—'], ['Department', p.departments.join(', ') || '—'], ...dayFacts(p)]
  const lop = Number(p.days['lop'] ?? 0)
  const why = whyFigures(p)

  return (
    <>
      <PageHead
        parent={parent}
        title="Payslip"
        sub={`${p.name} · ${monthName(p.month)}${p.live ? ' · live figures' : ''}`}
        actions={
          <>
            <Btn onClick={() => window.print()}>Print or save as PDF</Btn>
            <Btn variant="outline" onClick={() => toast({ title: 'Payslip saved', rec: `${p.name}, ${monthName(p.month)}`, text: downloadPayslip(p, tenant.name) })}>
              Download CSV
            </Btn>
          </>
        }
      />
      {p.live ? (
        <Banner tone="warning" title="This run is not approved yet">
          These figures are live and change until the run is approved. No one else can see this payslip yet.
        </Banner>
      ) : null}
      {p.warnings.length ? (
        <Banner tone="danger" title="Worth a look">
          {warningsText(p.warnings)}
        </Banner>
      ) : null}

      <Card padded className="max-w-235">
        <Inline align="flex-start" justify="space-between" gap={20} wrap className="pb-4" style={{ borderBottom: '2px solid var(--foreground)' }}>
          <div>
            <div className="text-h3 font-bold">{tenant.name}</div>
            <div className="tf-muted text-small">Payslip for {monthName(p.month)}</div>
          </div>
          <div className="text-right">
            <div className="tf-muted text-small">Net pay</div>
            <div className="font-mono tabular-nums whitespace-nowrap text-display font-bold">{rupees(p.net)}</div>
          </div>
        </Inline>

        <Fields style={{ margin: '16px 0 4px' }}>
          {facts.map(([label, v]) => (
            <Field key={label} label={label} as="text">
              <ReadOnly>{v}</ReadOnly>
            </Field>
          ))}
        </Fields>

        <div className={`${SPLIT} mt-4.5`}>
          <div>
            <Label>Earnings</Label>
            <Lines list={p.earnings} />
            {lop > 0 ? <Note top={6}>Reduced for {lop} unpaid day{lop === 1 ? '' : 's'}.</Note> : null}
            <Sum label="Gross earnings" value={p.gross} />
          </div>
          <div>
            <Label>Deductions</Label>
            <Lines list={p.deductions} tone="warn" />
            <Sum label="Total deductions" value={p.total_deductions} tone="warn" />
          </div>
        </div>

        {p.reimbursements.length ? (
          <Card padded top={16} className="bg-tint">
            <Label>Reimbursed on top of salary</Label>
            <Lines list={p.reimbursements} tone="ok" />
            <Note top={10}>Paid back at cost and not taxed, which is why it sits outside earnings rather than inside them.</Note>
          </Card>
        ) : null}

        <NetPay title={`Net pay ${rupees(p.net)}`} words={p.net_in_words} />

        <div className={`${SPLIT} mt-4.5`}>
          <Card padded className="bg-tint">
            <Label>Paid by the company on top of your salary</Label>
            <Lines list={p.employer} />
            <Note top={10}>These do not come out of your pay. They are part of your cost to company.</Note>
          </Card>
          <Card padded className="bg-tint">
            <Label>Year to date — {p.year_to_date.months} month{p.year_to_date.months === 1 ? '' : 's'}</Label>
            <Pay label="Gross earnings" value={p.year_to_date.gross} />
            <Pay label="Deductions" value={p.year_to_date.deductions} tone="warn" />
            <Pay label="Tax deducted" value={p.year_to_date.tds} tone="warn" />
            <Sum label="Net received" value={p.year_to_date.net} tone="ok" />
          </Card>
        </div>

        <div className="mt-5">
          <Reasons rows={why} />
        </div>

        <Assumption title="Tax here follows the rates on file">
          The server works tax out from the rate tables your company has confirmed. <b>Confirm the numbers with whoever files your returns before anyone is paid on them.</b>
        </Assumption>
        <Note size="label" top={14}>Computer-generated. No signature is required.</Note>
      </Card>
      {own ? null : (
        <Btn variant="outline" onClick={() => go({ to: '/payslips' })}>
          Back to payslips
        </Btn>
      )}
    </>
  )
}
