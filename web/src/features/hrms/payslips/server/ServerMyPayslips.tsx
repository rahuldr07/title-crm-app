import { useGo } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useSession } from '@/domain/auth/SessionProvider'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { DataTable } from '@/shared/ui/DataTable'
import { Fault } from '@/shared/ui/Fault'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { monthName, num, rupees } from '@/domain/payroll/payroll.map'
import { loadMyPayslip, useMyPayslip } from '@/domain/payroll/usePayrollServer'
import { LoanCard } from '@/features/hrms/payslips/LoanCard'
import { savePayslip } from './downloads'

export function ServerMyPayslips() {
  const go = useGo()
  const book = usePayrollBook()
  const { me, tenant } = useSession()
  const { toast } = useUi()
  const [fault, refuse] = useRefusal()
  const list = book.mine
  const newest = list[0]
  const latest = useMyPayslip(newest?.payslip_id)
  const open = (month: string) => go({ to: '/payslips/$personId', params: { personId: 'me' }, search: { m: month } })

  if (book.unread.includes('mine')) {
    return (
      <>
        <PageHead band title="My payslips" />
        <Banner tone="danger" title="Your payslips could not be read from the server">
          Reload to try again.
        </Banner>
      </>
    )
  }

  if (!newest) {
    return (
      <>
        <PageHead band title="My payslips" sub={me.n} />
        <Card padded className="max-w-140">
          <Note size="body" margin={0}>
            Nothing is published yet. A payslip appears here once payroll for its month is approved and released, so you are not missing anything.
          </Note>
        </Card>
      </>
    )
  }

  const ytd = latest.data?.year_to_date

  return (
    <>
      <PageHead
        band
        title="My payslips"
        sub={`${me.n} · ${list.length} published`}
        actions={<Btn onClick={() => open(newest.month)}>Open {monthName(newest.month)}</Btn>}
        figures={
          <Kpis strip>
            <Kpi title="Last net pay" value={rupees(newest.net)} valueTone="ok" detail={monthName(newest.month)} hint="Open that payslip" onClick={() => open(newest.month)} />
            <Kpi title="Gross that month" value={rupees(newest.gross)} detail="before deductions" hint="Open that payslip" onClick={() => open(newest.month)} />
            {ytd ? (
              <>
                <Kpi title="Deducted this year" value={rupees(ytd.deductions)} valueTone="warn" detail={`of which ${rupees(ytd.tds)} tax`} />
                <Kpi title="Received this year" value={rupees(ytd.net)} detail={`${ytd.months} month${ytd.months === 1 ? '' : 's'} so far`} />
              </>
            ) : null}
          </Kpis>
        }
      />

      <LoanCard personId={me.id} />

      <SectionHead id="mpList">Every payslip</SectionHead>
      <Fault text={fault} />
      <DataTable
        noun="payslips"
        min={760}
        mobile="cards"
        cols={[{ l: 'Month', w: 150, f: 0, card: 'primary' }, { l: 'Gross', w: 140, f: 0, num: true, card: 'hide' }, { l: 'Deductions', w: 140, f: 0, num: true, card: 'secondary' }, { l: 'Net pay', w: 140, f: 0, num: true, card: 'secondary' }, { l: '', sort: false, pin: 'end' }]}
        rows={list.map((s) => ({
          id: s.payslip_id,
          onClick: () => open(s.month),
          label: `Open the ${monthName(s.month)} payslip`,
          c: [
            { v: monthName(s.month), sort: s.month },
            { v: rupees(s.gross), mono: true, sort: num(s.gross) },
            { v: rupees(s.deductions), mono: true, tone: 'warn', sort: num(s.deductions) },
            { v: rupees(s.net), mono: true, tone: 'ok', sort: num(s.net) },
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
        emptyText="Nothing published yet. A payslip appears here once payroll for its month is approved and released."
      />
    </>
  )
}
