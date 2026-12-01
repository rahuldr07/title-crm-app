import { useStageName } from '@/domain/company/naming'
import { useParams, useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { PageHead } from '@/shared/ui/PageHead'
import { useSession } from '@/domain/auth/SessionProvider'
import { PAYMONTHS } from '@/data/hrms'
import { LATEST_PAY_MONTH, payCfgOf, runIn, runStateOf, useRuns } from '@/domain/payroll/payruns'
import { useStaff, findPerson } from '@/domain/people/roster'
import { payslipOf, ytd } from '@/domain/payroll/payroll'
import { ptStateOf } from '@/domain/payroll/structure'
import { PAY_WORDS, payParts } from '@/domain/payroll/payWords'
import { words } from '@/domain/payroll/amountInWords'
import { fyOfPayMonth } from '@/domain/payroll/fiscalYear'
import { inr, inr2 } from '@/domain/company/money'
import { roleName } from '@/domain/auth/permissions'
import { usePayslipDownloads } from '@/shared/hooks/usePayslipDownloads'
import { fmtUsDate, ordinal } from '@/shared/lib/format'
import { bankProblem } from '@/shared/lib/forms'
import { Note } from '@/shared/ui/Layout'
import { PayslipHead, PayslipSheet, type SlipView } from './PayslipParts'
import { payslipMark, payslipNote, seedSlipRun } from '@/features/hrms/payslips/payslips'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { ServerPayslipDetail } from '@/features/hrms/payslips/server/ServerPayslipDetail'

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
              ? { to: '/payroll', search: { part: 'payslips' }, label: 'Payslips' }
              : { to: '/me/pay', label: 'My pay' }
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
        <PageHead parent={{ to: '/me/pay', label: 'My pay' }} title={`${month} is not out yet`} />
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
      head: `Basic is ${cfg.basicPct}% of your monthly salary`,
      detail: 'Set by the labour codes, which require basic to be at least half. Everything statutory is calculated from it.',
    },
    {
      head: `Provident fund is ${cfg.pfPct}% of ${cfg.pfOnFullBasic ? 'basic and VDA' : `basic and VDA, capped at a ${inr(cfg.pfWageCeiling)} wage`}`,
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

  const slip = seedSlipRun(run.state)
  const note = payslipNote(slip, person.n.split(' ')[0] ?? person.n, month)
  const parts = payParts(s)
  const problem = bankProblem(person.bank)
  const full = mine || can('people')
  const shown = (v: string) => (!v?.trim() ? 'Not on file' : full ? v : `•••• ${v.trim().slice(-4)}`)
  const leave = s.a.paidLeave || s.a.lop ? [s.a.paidLeave ? `${s.a.paidLeave} paid` : '', s.a.lop ? `${s.a.lop} unpaid` : ''].filter(Boolean).join(' · ') : 'No leave this month'
  const view: SlipView = {
    company: tenant.name,
    state: `Payslip for ${month}${run.by && slip !== 'draft' ? ` · approved by ${run.by}` : ''}`,
    afterDed: inr2(parts.afterDed),
    netWords: `Rupees ${words(parts.paid)}`,
    facts: [
      ['Name', person.n],
      ['Employee ID', person.id.toUpperCase()],
      ['Department', person.dep.map(stageName).join(', ') || '—'],
      ['Role', roleName(person.r)],
      ['Date of joining', person.doj ? fmtUsDate(person.doj) : '—'],
      ['Work state', ptStateOf(person, cfg)],
      ['PAN', shown(person.pan)],
      ['UAN', shown(person.uan)],
      ...(person.esicNo ? [['ESIC no.', shown(person.esicNo)] as [string, string]] : []),
      ['Bank account', problem ? 'Not on file' : `${person.bank.name || 'Account'} ending ${person.bank.acct.trim().slice(-4)}`],
      ['Days in the month', String(s.a.days)],
      ['Paid days', String(s.a.working - s.unpaid)],
      ['Leave', leave],
    ],
    earnings: s.earn.map(([l, v]) => [l, inr2(v)]),
    gross: inr2(s.gross),
    lopNote: s.unpaid ? `Basic and both allowances are paid for ${s.a.working - s.unpaid} of ${s.a.working} working days. ${s.unpaid} unpaid day${s.unpaid === 1 ? '' : 's'} at ${inr(s.perDay)} a day comes to ${inr2(s.lopAmt)} less than the full month of ${inr2(s.st.gross)}.` : undefined,
    deductions: s.ded.filter(([, v]) => v).map(([l, v]) => [l, inr2(v)]),
    totalDed: inr2(s.totalDed),
    reimbursed: s.reimb.map(([l, v]) => [l, inr2(v)]),
    paidTo: problem ? null : `to the account ending ${person.bank.acct.trim().slice(-4)}${slip === 'published' ? ` on the ${ordinal(cfg.payDay)}` : ''}`,
    paidTotal: inr2(parts.paid),
    employer: s.employer.map(([l, v]) => [l, inr2(v)]),
    ytdLabel: `Year to date · ${fyOfPayMonth(month)}`,
    ytd: [
      ['Gross earnings', inr2(y.gross)],
      ['Deductions', inr2(y.ded)],
      ['Tax deducted', inr2(y.tds)],
      [PAY_WORDS.paid, inr2(y.net)],
    ],
    reasons,
    assumption: [
      'Tax here is illustrative',
      <>
        The slabs are the new-regime rates and the arithmetic is right, but a real payroll takes account of declarations, other income and prior employment. <b>Confirm the numbers with whoever files your returns before anyone is paid on them.</b>
      </>,
    ],
  }

  return (
    <>
      <PayslipHead
        own={mine}
        name={person.n}
        month={month}
        run={month}
        note={note}
        bank={problem ? { problem, fix: mine ? undefined : () => navigate({ to: '/people/$personId', params: { personId: person.id } }) } : undefined}
        onCsv={() => download.payslip(person, month)}
      />
      <PayslipSheet v={view} mark={payslipMark(slip, mine)} />
    </>
  )
}

export default function PayslipDetail() {
  const book = usePayrollBook()
  return <ServerScreen title="Payslip" needs={[]} connected={book.server} server={<ServerPayslipDetail />} seed={<SeedPayslipDetail />} />
}
