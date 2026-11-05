import { useStageName } from '@/domain/company/naming'
import { useParams, useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Assumption } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { DetailRow } from '@/shared/ui/DetailList'
import { PageHead } from '@/shared/ui/PageHead'
import { useSession } from '@/domain/auth/SessionProvider'
import { PAYMONTHS } from '@/data/hrms'
import { LATEST_PAY_MONTH, payCfgOf, runIn, runStateOf, useRuns } from '@/domain/payroll/payruns'
import { useStaff, findPerson } from '@/domain/people/roster'
import { payslipOf, ytd } from '@/domain/payroll/payroll'
import { words } from '@/domain/payroll/amountInWords'
import { fyOfPayMonth } from '@/domain/payroll/fiscalYear'
import { inr, inr2 } from '@/domain/company/money'
import { roleName } from '@/domain/auth/permissions'
import { usePayslipDownloads } from '@/features/hrms/payslips/usePayslipDownloads'
import { fmtUsDate, ordinal } from '@/shared/lib/format'
import { Inline, Note } from '@/shared/ui/Layout'
import { DraftMark, Money, NetPay, Reasons, SPLIT, Total } from './PayslipParts'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { ServerPayslipDetail } from '@/features/hrms/payslips/server/ServerPayslipDetail'

const Row = ({ label, value, tone }: { label: string; value: number; tone?: 'warn' | 'ok' }) => (
  <Money label={label} value={inr2(value)} tone={tone} />
)

const Sum = ({ label, value, tone }: { label: string; value: number; tone?: 'warn' | 'ok' }) => (
  <Total label={label} value={inr2(value)} tone={tone} />
)

function SeedPayslipDetail() {
  const { personId } = useParams({ from: '/payslips/$personId' })
  const { m } = useSearch({ from: '/payslips/$personId' })
  const navigate = useGo()
  const stageName = useStageName()
  const { me, tenant, can } = useSession()
  const download = usePayslipDownloads()
  const runs = useRuns()
  const staff = useStaff()

  const person = findPerson(staff, personId)
  const mine = person?.id === me.id
  const lastOut = PAYMONTHS.filter((x) => runs[x]?.published).at(-1)
  const month = m && PAYMONTHS.includes(m) ? m : mine && lastOut ? lastOut : LATEST_PAY_MONTH

  if (!person) {
    return (
      <>
        <PageHead
          parent={
            can('pricing')
              ? { to: '/payslips', label: 'Payslips' }
              : { to: '/mypay', label: 'My payslips' }
          }
          title="No such person"
        />
        <Card padded className="max-w-140">
          <Note size="body" margin={0}>
            Nobody on the roster has that reference.
          </Note>
        </Card>
      </>
    )
  }

  if (!mine && !can('pricing')) {
    return (
      <>
        <PageHead
          parent={{ to: '/mywork', label: 'My work' }}
          title="Not yours to open"
          sub={`${me.n} can only see their own payslips.`}
        />
        <Card padded className="max-w-140">
          <Note size="body" margin={0}>
            Seeing another person’s pay needs the “See pricing and invoices” permission, which your role
            does not have.
          </Note>
          <div className="mt-3.5">
            <Btn
              onClick={() =>
                navigate({ to: '/payslips/$personId', params: { personId: me.id }, search: { m: month } })
              }
            >
              Open mine instead
            </Btn>
          </div>
        </Card>
      </>
    )
  }

  const run = runIn(runs, month)

  if (mine && !run.published) {
    return (
      <>
        <PageHead parent={{ to: '/mypay', label: 'My payslips' }} title={`${month} is not out yet`} />
        <Card padded className="max-w-140">
          <Note size="body" margin={0}>
            {month} payroll is <b>{runStateOf(run.state)[0].toLowerCase()}</b>. Its payslip appears here once payroll is approved and published.
          </Note>
          {lastOut ? (
            <div className="mt-3.5">
              <Btn onClick={() => navigate({ to: '/payslips/$personId', params: { personId: me.id }, search: { m: lastOut } })}>Open {lastOut}</Btn>
            </div>
          ) : null}
        </Card>
      </>
    )
  }

  const s = payslipOf(person, month)
  const cfg = payCfgOf(month)
  const y = ytd(person, month)

  const left = (loan: (typeof s.loanDeds)[number]['loan']) => Math.max(0, Math.ceil((loan.amt - loan.paid) / loan.emi))
  const reasons = [
    {
      head: `Basic is ${cfg.basicPct}% of your monthly cost to company`,
      detail: 'Set by the labour codes, which require basic to be at least half. Everything statutory is calculated from it.',
    },
    {
      head: `Provident fund is ${cfg.pfPct}% of ${cfg.pfOnFullBasic ? 'basic' : `basic, capped at a ${inr(cfg.pfWageCeiling)} wage`}`,
      detail: `Deducted from you, and matched by the company at ${inr(s.st.epfEr)}.`,
    },
    {
      head: s.esi ? `ESI at ${cfg.esiPct}% applies because gross is under ${inr(cfg.esiGrossLimit)}` : `ESI does not apply — gross is above ${inr(cfg.esiGrossLimit)}`,
      detail: 'The threshold is statutory, not a company choice.',
    },
    ...s.loanDeds.map((d) => ({
      head: `${inr(d.amount)} recovered against your ${d.loan.kind === 'loan' ? 'loan' : 'advance'}`,
      detail: `${inr(d.loan.paid)} of ${inr(d.loan.amt)} repaid so far. ${left(d.loan)} instalment${left(d.loan) === 1 ? '' : 's'} left.`,
    })),
    ...(s.arr ? [{ head: `Arrears of ${inr(s.arr)} for an earlier month`, detail: 'Taxed in the month it is paid, which is this one.' }] : []),
    {
      head: 'Tax is this year’s estimate, spread evenly',
      detail: 'Computed on the new regime with the standard deduction, then divided by twelve. It moves if your declarations change.',
    },
  ]

  const facts: [string, string | number][] = [
    ['Name', person.n],
    ['Department', person.dep.map(stageName).join(', ') || '—'],
    ['Role', roleName(person.r)],
    ['Days in month', s.a.days],
    ['Working days', s.a.working],
    ['Paid leave', s.a.paidLeave],
    ['Unpaid days', s.a.lop],
  ]

  return (
    <>
      <PageHead
        parent={mine ? { to: '/mypay', label: 'My payslips' } : { to: '/payslips', label: 'Payslips' }}
        title={run.published ? 'Payslip' : 'Payslip (draft)'}
        sub={`${person.n} · ${month}`}
        actions={
          <>
            <Btn onClick={() => window.print()}>Print or save as PDF</Btn>
            <Btn variant="outline" onClick={() => download.payslip(person, month)}>
              Download CSV
            </Btn>
          </>
        }
      />

      <Card padded className="relative max-w-235">
        {run.published ? null : <DraftMark state={runStateOf(run.state)[0].toLowerCase()} />}
        <Inline align="flex-start" justify="space-between" gap={20} wrap className="pb-4" style={{ borderBottom: '2px solid var(--foreground)' }}>
          <div>
            <div className="text-lg font-bold">{tenant.name}</div>
            <div className="tf-muted text-13">
              {run.published ? '' : 'DRAFT · '}Payslip for {month}
              {run.at ? ` · approved ${fmtUsDate(run.at)}` : ''}
            </div>
          </div>
          <div className="text-right">
            <div className="tf-muted text-13">Net pay</div>
            <div className="font-mono tabular-nums whitespace-nowrap text-display font-bold">{inr2(s.net)}</div>
          </div>
        </Inline>

        <div className="grid mt-4 mb-1 min-[1081px]:grid-cols-2" style={{ columnGap: 'var(--space-6)' }}>
          {facts.map(([label, v]) => (
            <DetailRow key={label} label={label} value={<b>{String(v)}</b>} />
          ))}
        </div>

        <div className={`${SPLIT} mt-4.5`}>
          <div>
            <Label>Earnings</Label>
            {s.earn.map(([label, v]) => (
              <Row key={label} label={label} value={v} />
            ))}
            {s.a.lop ? (
              <Inline align={false} justify="space-between" className="py-2 px-0 text-13 text-warning-strong">
                <span>
                  Reduced for {s.a.lop} unpaid day{s.a.lop === 1 ? '' : 's'} at {inr2(s.perDay)} a day
                </span>
                <b className="font-mono tabular-nums whitespace-nowrap">−{inr2(s.lopAmt)}</b>
              </Inline>
            ) : null}
            <Sum label="Gross earnings" value={s.gross} />
          </div>
          <div>
            <Label>Deductions</Label>
            {s.ded.map(([label, v]) => (
              <Row key={label} label={label} value={v} tone="warn" />
            ))}
            <Sum label="Total deductions" value={s.totalDed} tone="warn" />
          </div>
        </div>

        {s.reimb.length ? (
          <Card padded top={16} className="bg-muted">
            <Label>Reimbursed on top of salary</Label>
            {s.reimb.map(([label, v]) => (
              <Row key={label} label={label} value={v} tone="ok" />
            ))}
            <Note top={10}>
              Paid back at cost and not taxed, which is why it sits outside earnings rather than inside
              them.
            </Note>
          </Card>
        ) : null}

        <NetPay
          paid={!!run.published}
          title={`Net pay ${inr2(s.net)}`}
          words={`Rupees ${words(s.net)} · ${run.published ? `credited to the account on file on the ${ordinal(cfg.payDay)}` : 'not paid: the run is not approved and published yet'}`}
        />

        <div className={`${SPLIT} mt-4.5`}>
          <Card padded className="bg-muted">
            <Label>Paid by the company on top of your salary</Label>
            {s.employer.map(([label, v]) => (
              <Row key={label} label={label} value={v} />
            ))}
            <Note top={10}>
              These do not come out of your pay. They are part of your cost to company, which is why the
              CTC on your letter is higher than twelve times the gross above.
            </Note>
          </Card>
          <Card padded className="bg-muted">
            <Label>Year to date — {fyOfPayMonth(month)}</Label>
            <Row label="Gross earnings" value={y.gross} />
            <Row label="Deductions" value={y.ded} tone="warn" />
            <Row label="Tax deducted" value={y.tds} tone="warn" />
            <Sum label="Net received" value={y.net} tone="ok" />
          </Card>
        </div>

        <div className="mt-5">
          <Reasons rows={reasons} />
        </div>

        <Assumption title="Tax here is illustrative">
          The slabs are the new-regime rates and the arithmetic is right, but a real payroll takes
          account of declarations, other income and prior employment.{' '}
          <b>Confirm the numbers with whoever files your returns before anyone is paid on them.</b>
        </Assumption>

        <Note size="label" top={14}>
          Computer-generated. No signature is required.
        </Note>
      </Card>
    </>
  )
}

export default function PayslipDetail() {
  const book = usePayrollBook()
  return <ServerScreen title="Payslip" needs={[]} connected={book.server} server={<ServerPayslipDetail />} seed={<SeedPayslipDetail />} />
}
