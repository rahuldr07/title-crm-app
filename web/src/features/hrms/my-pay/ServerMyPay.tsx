import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { useVariant } from '@/shared/lib/appearance'
import { BestPerformer } from '@/shared/ui/BestPerformer'
import { useSession } from '@/domain/auth/SessionProvider'
import { inr2 } from '@/domain/company/money'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { money } from '@/domain/loans/loans.map'
import { loanRefusal, useLoansBook } from '@/domain/loans/loansBook'
import { useAdvanceLimit, useLoanDetails } from '@/domain/loans/useLoansServer'
import { monthKeyOf, monthName, num, rupees } from '@/domain/payroll/payroll.map'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { fyOf } from '@/domain/payroll/fiscalYear'
import { cn } from '@/shared/lib/cn'
import { loadMyPayslip, useMyPayslip } from '@/domain/payroll/usePayrollServer'
import { useGo } from '@/shared/hooks/useGo'
import { savePayslip } from '@/shared/hooks/payslipFile'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { wallNow } from '@/shared/lib/clock'
import { istDay } from '@/shared/lib/ist'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { DataTable } from '@/shared/ui/DataTable'
import { Fault } from '@/shared/ui/Fault'
import { Note } from '@/shared/ui/Layout'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { ComingNext } from './ComingNext'
import { LatestPay } from './LatestPay'
import { AdvanceRow, LoanPanel, MyLoans, useAskLoan } from './MyLoans'
import { comingNext, loanKind, payFigures, shownPay, wireInstalment, wireLoanView } from './myPay'
import { PAY_WORDS } from '@/domain/payroll/payWords'

const mono = (text: string) => <span className="font-mono tabular-nums">{text}</span>

export function ServerMyPay() {
  const reference = useVariant() === 'reference'
  const go = useGo()
  const book = usePayrollBook()
  const loansBook = useLoansBook()
  const { tenant } = useSession()
  const { toast } = useUi()
  const [fault, refuse] = useRefusal()
  const ask = useAskLoan(true)
  const list = book.mine
  const newest = list[0]
  const latest = useMyPayslip(newest?.payslip_id)
  const openPayslip = (month: string) => go({ to: '/payslips/$personId', params: { personId: 'me' }, search: { m: month } })

  const unread = book.unread.includes('mine')
  const attendance = useAttendanceBook()
  const leave = useLeaveBook()
  const today = attendance.today
  const balances = leave.balances
  const mineId = today?.day.staff_member_id ?? balances?.staff_member_id ?? latest.data?.staff_member_id
  const known = !loansBook.caps.view || mineId !== undefined
  const mine = loansBook.caps.view ? loansBook.loans.filter((l) => l.staff_member_id === mineId) : loansBook.loans
  const open = mine.filter((l) => l.status === 'active' || l.status === 'paused')
  const details = useLoanDetails(open.map((l) => l.id))
  const noAdvance = known && !mine.some((l) => l.kind === 'advance' && (l.status === 'requested' || l.status === 'active' || l.status === 'paused'))
  const askAdvance = loanRefusal(loansBook, 'Asking for an advance', 'request', 'loans')
  const limit = useAdvanceLimit(noAdvance && !askAdvance).data
  const month = monthKeyOf(istDay(wallNow()))
  const refused = loanRefusal(loansBook, 'Asking for a loan', 'request', 'loans')
  const ytd = latest.data?.year_to_date
  const total = (k: 'gross' | 'deductions' | 'net') => rupees(String(list.reduce((a, x) => a + num(x[k]), 0)))
  const side = loansBook.noRecord || loansBook.unread.includes('loans') || open.length > 0 || mine.some((l) => l.status === 'requested')
  const coming = comingNext({
    month: '',
    overtimeMins: attendance.overtime
      .filter((o) => o.staff_member_id === mineId && o.decision === 'approved' && monthKeyOf(o.work_on) === month)
      .reduce((a, o) => a + o.minutes, 0),
    claims: [],
    instalments: open.flatMap((l, i) => {
      const schedule = details[i]?.data?.schedule
      return (schedule && wireInstalment(l, schedule, month)) || []
    }),
    unpaidDays: leave.requests
      .filter((r) => r.staff_member_id === mineId && r.status === 'approved' && monthKeyOf(r.ends_on) === month)
      .reduce((a, r) => a + (Number(r.unpaid_days) || 0), 0),
  })

  return (
    <>
      <PageHead title="My pay" sub={reference ? 'View salary payments, payslips and expense claims.' : 'Only you, Payroll and the admin see this page.'} more={[{ label: 'Ask for a loan', refused, onSelect: () => ask('loan') }]} />
      <div className={cn('grid grid-cols-[minmax(0,1fr)] items-start gap-(--stack)', side && 'min-[1080px]:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]')}>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-(--stack)">
          {unread ? (
            <Banner tone="danger" title="Your payslips could not be read from the server">
              Reload to try again.
            </Banner>
          ) : !newest ? (
            <Card padded>
              <Note size="body" margin={0}>
                Nothing is published yet. A payslip appears here once payroll for its month is approved and released, so you are not missing anything.
              </Note>
            </Card>
          ) : (
            <LatestPay month={monthName(newest.month)} {...shownPay(payFigures({ gross: num(newest.gross), taken: num(newest.deductions), claims: latest.data?.payslip_id === newest.payslip_id ? num(latest.data.reimbursed) : 0, net: num(newest.net) }), inr2)} onOpen={() => openPayslip(newest.month)} />
          )}
          <BestPerformer />
          <ComingNext month={monthName(month)} rows={coming} show={inr2} />
          {newest && !unread ? (
            <section aria-labelledby="my-payslips">
              <SectionHead id="my-payslips">{reference ? 'Payslip history' : 'Payslips'}</SectionHead>
              <Fault text={fault} />
              <DataTable
                noun="payslips"
                min={560}
                mobile="cards"
                cols={[
                  { l: 'Month', w: 150, f: 0, card: 'primary' },
                  { l: reference ? 'Gross earnings' : 'Earned', w: 120, f: 0, num: true, card: 'hide' },
                  { l: reference ? 'Deductions' : 'Taken off', w: 120, f: 0, num: true, card: 'secondary' },
                  { l: PAY_WORDS.paid, w: 140, f: 0, num: true, card: 'secondary' },
                  { l: reference ? 'Actions' : '', sort: false, pin: 'end' },
                ]}
                rows={list.map((s) => ({
                  id: s.payslip_id,
                  onClick: () => openPayslip(s.month),
                  label: `Open the ${monthName(s.month)} payslip`,
                  c: [
                    { v: monthName(s.month), sort: s.month },
                    { v: rupees(s.gross), mono: true, sort: num(s.gross) },
                    { v: rupees(s.deductions), mono: true, sort: num(s.deductions) },
                    { v: rupees(s.net), mono: true, sort: num(s.net) },
                    {
                      raw: (
                        <Btn
                          variant="outline"
                          size="sm"
                          aria-label={`Download the ${monthName(s.month)} payslip`}
                          onClick={() => void savePayslip(toast, refuse, () => loadMyPayslip(s.payslip_id), tenant.name, monthName(s.month))}
                        >
                          Download
                        </Btn>
                      ),
                    },
                  ],
                }))}
                footer={[reference ? `Total · ${list.length === 1 ? '1 month' : `${list.length} months`}` : `Total of ${list.length === 1 ? 'this month' : `these ${list.length} months`}`, mono(total('gross')), mono(total('deductions')), mono(total('net')), '']}
                emptyText="Nothing published yet. A payslip appears here once payroll for its month is approved and released."
              />
              {ytd ? (
                <Note top={10}>
                  {fyOf(new Date(Number(newest.month.slice(0, 4)), Number(newest.month.slice(5, 7)) - 1, 1))} (April to March) so far: {rupees(ytd.net)} paid to account{reference ? ' · ' : ', and '}{rupees(ytd.tds)} tax {reference ? 'deducted' : 'taken off'}.
                </Note>
              ) : null}
            </section>
          ) : null}
          {noAdvance && !loansBook.unread.includes('loans') ? <AdvanceRow limit={limit ? inr2(money(limit.limit)) : null} refused={askAdvance} ask={() => ask('advance')} /> : null}
        </div>
        <div className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)] gap-(--stack)', !side && 'hidden')}>
          {loansBook.noRecord ? (
            <Banner tone="warning" title="Your account has no staff record">
              Loans belong to a staff record. A company admin can link one under People, on the person’s page.
            </Banner>
          ) : null}
          {loansBook.unread.includes('loans') ? (
            <Banner tone="danger" title="Your loans could not be read from the server">
              Reload to try again.
            </Banner>
          ) : (
            <MyLoans waiting={mine.filter((l) => l.status === 'requested').map((l) => ({ id: l.id, kind: loanKind(l.kind), fact: `${inr2(money(l.amount))} · ${inr2(money(l.emi))} a month` }))}>
              {open.map((l, i) => {
                const d = details[i]
                const unread = d?.data ? null : d?.isError ? 'The instalments could not be read from the server. Reload to try again.' : 'Reading the instalments from the server.'
                return <LoanPanel key={l.id} loan={wireLoanView(l, d?.data?.schedule ?? null, unread)} />
              })}
            </MyLoans>
          )}
        </div>
      </div>
    </>
  )
}
