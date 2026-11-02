import { useParams, useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { useSession } from '@/domain/auth/SessionProvider'
import { Assumption, Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { DetailRow, Rows } from '@/shared/ui/DetailList'
import { Field, Fields, ReadOnly } from '@/shared/ui/Form'
import { Inline, Note } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { dayFacts, monthName, rupees, whyFigures } from '@/domain/payroll/payroll.map'
import { useMyPayslip, useRunPayslip } from '@/domain/payroll/usePayrollServer'
import type { WireLine } from '@/domain/payroll/payroll.api'
import { downloadPayslip } from './downloads'

function Money({ label, value, tone }: { label: string; value: string; tone?: 'warn' | 'ok' }) {
  return <DetailRow label={label} value={<b className={`mono ${tone ?? ''}`}>{rupees(value)}</b>} />
}

function Total({ label, value, tone }: { label: string; value: string; tone?: 'warn' | 'ok' }) {
  return (
    <Inline align={false} justify="space-between" className="pt-3 pb-0 px-0 text-lead">
      <b>{label}</b>
      <b className={`mono ${tone ?? ''}`}>{rupees(value)}</b>
    </Inline>
  )
}

const Lines = ({ list, tone }: { list: readonly WireLine[]; tone?: 'warn' | 'ok' }) => (
  <>
    {list.map((l, i) => (
      <Money key={`${l.code}-${i}`} label={l.label} value={l.amount} {...(tone ? { tone } : {})} />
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
        <Banner kind="d" icon="⚑" title="This payslip could not be read from the server">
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
            <Btn variant="outline" onClick={() => toast(downloadPayslip(p, tenant.name))}>
              Download CSV
            </Btn>
          </>
        }
      />
      {p.live ? (
        <Banner kind="r" icon="◷" title="This run is not approved yet">
          These figures are live and change until the run is approved. No one else can see this payslip yet.
        </Banner>
      ) : null}
      {p.warnings.length ? (
        <Banner kind="d" icon="⚑" title="Worth a look">
          {p.warnings.join(' ')}
        </Banner>
      ) : null}

      <Card padded className="max-w-235">
        <Inline align="flex-start" justify="space-between" gap={20} wrap className="pb-4" style={{ borderBottom: '2px solid var(--foreground)' }}>
          <div>
            <div className="text-h3 font-bold">{tenant.name}</div>
            <div className="gr text-small">Payslip for {monthName(p.month)}</div>
          </div>
          <div className="text-right">
            <div className="gr text-small">Net pay</div>
            <div className="mono text-display font-bold">{rupees(p.net)}</div>
          </div>
        </Inline>

        <Fields style={{ margin: '16px 0 4px' }}>
          {facts.map(([label, v]) => (
            <Field key={label} label={label} as="text">
              <ReadOnly>{v}</ReadOnly>
            </Field>
          ))}
        </Fields>

        <div className="two mt-4.5">
          <div>
            <Label>Earnings</Label>
            <Lines list={p.earnings} />
            {lop > 0 ? <Note top={6}>Reduced for {lop} unpaid day{lop === 1 ? '' : 's'}.</Note> : null}
            <Total label="Gross earnings" value={p.gross} />
          </div>
          <div>
            <Label>Deductions</Label>
            <Lines list={p.deductions} tone="warn" />
            <Total label="Total deductions" value={p.total_deductions} tone="warn" />
          </div>
        </div>

        {p.reimbursements.length ? (
          <Card padded top={16} className="bg-tint">
            <Label>Reimbursed on top of salary</Label>
            <Lines list={p.reimbursements} tone="ok" />
            <Note top={10}>Paid back at cost and not taxed, which is why it sits outside earnings rather than inside them.</Note>
          </Card>
        ) : null}

        <div className="rw rounded-md py-3.5 px-4 mt-4.5" style={{ background: 'var(--oktint)' }}>
          <span className="ok text-lead">✓</span>
          <span>
            <b className="text-lead">Net pay {rupees(p.net)}</b>
            <div className="sd">{p.net_in_words}</div>
          </span>
          <span />
        </div>

        <div className="two mt-4.5">
          <Card padded className="bg-tint">
            <Label>Paid by the company on top of your salary</Label>
            <Lines list={p.employer} />
            <Note top={10}>These do not come out of your pay. They are part of your cost to company.</Note>
          </Card>
          <Card padded className="bg-tint">
            <Label>Year to date — {p.year_to_date.months} month{p.year_to_date.months === 1 ? '' : 's'}</Label>
            <Money label="Gross earnings" value={p.year_to_date.gross} />
            <Money label="Deductions" value={p.year_to_date.deductions} tone="warn" />
            <Money label="Tax deducted" value={p.year_to_date.tds} tone="warn" />
            <Total label="Net received" value={p.year_to_date.net} tone="ok" />
          </Card>
        </div>

        <div className="lb mt-5">How these figures were arrived at</div>
        <Rows bare>
          {why.map((w) => (
            <div className="rw" key={w.head}>
              <span className="gr">·</span>
              <span>
                <b>{w.head}</b>
                <div className="sd gr">{w.detail}</div>
              </span>
              <span />
            </div>
          ))}
        </Rows>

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
