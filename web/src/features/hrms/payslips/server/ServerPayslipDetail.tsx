import { useParams, useSearch } from '@tanstack/react-router'
import { useSession } from '@/domain/auth/SessionProvider'
import { Banner } from '@/shared/ui/Banner'
import { Note } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { dayFacts, monthName, rupees, warningsText, whyFigures } from '@/domain/payroll/payroll.map'
import { useMyPayslip, useRunPayslip } from '@/domain/payroll/usePayrollServer'
import type { WireLine } from '@/domain/payroll/payroll.api'
import { PAY_WORDS, payParts } from '@/domain/payroll/payWords'
import { downloadPayslip } from '@/shared/hooks/payslipFile'
import { PayslipHead, PayslipSheet, type SlipView } from '@/features/hrms/payslips/detail/PayslipParts'
import { payslipMark, payslipNote, serverSlipRun } from '@/features/hrms/payslips/payslips'

export function ServerPayslipDetail() {
  const { personId } = useParams({ from: '/payslips/$personId' })
  const { m } = useSearch({ from: '/payslips/$personId' })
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
  const parent = own ? { to: '/me/pay', label: 'My pay' } : { to: '/payroll', label: 'Payroll' }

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

  const slip = own ? 'published' : serverSlipRun(run?.status)
  const note = payslipNote(slip, p.name.split(' ')[0] ?? p.name, monthName(p.month))
  const lop = Number(p.days['lop'] ?? 0)
  const lines = (list: readonly WireLine[]): [string, string][] => list.filter((l) => Number(l.amount) !== 0).map((l) => [l.label, rupees(l.amount)])
  const parts = payParts({ net: Number(p.net), claims: Number(p.reimbursed) })
  const view: SlipView = {
    company: tenant.name,
    state: `Payslip for ${monthName(p.month)}`,
    afterDed: rupees(parts.afterDed.toFixed(2)),
    netWords: p.net_in_words,
    facts: [['Name', p.name], ['Employee ID', p.employee_code ?? '—'], ['Department', p.departments.join(', ') || '—'], ...dayFacts(p).filter(([, v]) => Number.parseFloat(v) !== 0)],
    earnings: lines(p.earnings),
    gross: rupees(p.gross),
    lopNote: lop > 0 ? `Reduced for ${lop} unpaid day${lop === 1 ? '' : 's'}.` : undefined,
    deductions: lines(p.deductions),
    totalDed: rupees(p.total_deductions),
    reimbursed: lines(p.reimbursements),
    paidTo: 'to the bank account on file',
    paidTotal: rupees(parts.paid.toFixed(2)),
    employer: lines(p.employer),
    ytdLabel: `Year to date · ${p.year_to_date.months} month${p.year_to_date.months === 1 ? '' : 's'}`,
    ytd: [
      ['Gross earnings', rupees(p.year_to_date.gross)],
      ['Deductions', rupees(p.year_to_date.deductions)],
      ['Tax deducted', rupees(p.year_to_date.tds)],
      [PAY_WORDS.paid, rupees(p.year_to_date.net)],
    ],
    reasons: whyFigures(p),
    assumption: [
      'Tax here follows the rates on file',
      <>
        The server works tax out from the rate tables your company has confirmed. <b>Confirm the numbers with whoever files your returns before anyone is paid on them.</b>
      </>,
    ],
  }

  return (
    <>
      <PayslipHead own={own} name={p.name} month={monthName(p.month)} run={p.month} note={note} onCsv={() => toast({ title: 'Payslip saved', rec: `${p.name}, ${monthName(p.month)}`, text: downloadPayslip(p, tenant.name) })} />
      {p.warnings.length ? (
        <Banner tone="danger" title="Worth a look">
          {warningsText(p.warnings)}
        </Banner>
      ) : null}
      <PayslipSheet v={view} mark={payslipMark(slip, own)} />
    </>
  )
}
