import { useGo } from '@/shared/hooks/useGo'
import { useSession } from '@/domain/auth/SessionProvider'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { DataTable } from '@/shared/ui/DataTable'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { monthName, num, rupees } from '@/domain/payroll/payroll.map'
import { loadMyPayslip, useMyPayslip } from '@/domain/payroll/usePayrollServer'
import { LoanCard } from '@/features/hrms/payslips/LoanCard'
import { downloadPayslip } from './downloads'

export function ServerMyPayslips() {
  const go = useGo()
  const book = usePayrollBook()
  const { me, tenant } = useSession()
  const { toast } = useUi()
  const list = book.mine
  const newest = list[0]
  const latest = useMyPayslip(newest?.payslip_id)
  const open = (month: string) => go({ to: '/payslips/$personId', params: { personId: 'me' }, search: { m: month } })

  if (book.unread.includes('mine')) {
    return (
      <>
        <PageHead title="My payslips" />
        <Banner kind="d" icon="⚑" title="Your payslips could not be read from the server">
          Reload to try again.
        </Banner>
      </>
    )
  }

  if (!newest) {
    return (
      <>
        <PageHead title="My payslips" sub={me.n} />
        <Card padded className="max-w-140">
          <Note plain size="body" margin={0}>
            Nothing is published yet. A payslip appears here once payroll for its month is approved and released, so you are not missing anything.
          </Note>
        </Card>
      </>
    )
  }

  const ytd = latest.data?.year_to_date

  return (
    <>
      <PageHead title="My payslips" sub={`${me.n} · ${list.length} published`} actions={<Btn onClick={() => open(newest.month)}>Open {monthName(newest.month)}</Btn>} />
      <Kpis>
        <Kpi title="Last net pay" value={rupees(newest.net)} valueTone="ok" valueSize="var(--t-h1)" detail={monthName(newest.month)} chevron hint="Open that payslip" onClick={() => open(newest.month)} />
        <Kpi title="Gross that month" value={rupees(newest.gross)} valueSize="var(--t-h1)" detail="before deductions" chevron hint="Open that payslip" onClick={() => open(newest.month)} />
        {ytd ? (
          <>
            <Kpi title="Deducted this year" value={rupees(ytd.deductions)} valueTone="warn" valueSize="var(--t-h1)" detail={`of which ${rupees(ytd.tds)} tax`} />
            <Kpi title="Received this year" value={rupees(ytd.net)} valueSize="var(--t-h1)" detail={`${ytd.months} month${ytd.months === 1 ? '' : 's'} so far`} />
          </>
        ) : null}
      </Kpis>

      <LoanCard personId={me.id} />

      <SectionHead id="mpList">Every payslip</SectionHead>
      <DataTable
        noun="payslips"
        min={760}
        cols={[{ l: 'Month', w: 150, f: 0 }, { l: 'Gross', w: 140, f: 0 }, { l: 'Deductions', w: 140, f: 0 }, { l: 'Net pay', w: 140, f: 0 }, { l: '', sort: false }]}
        rows={list.map((s) => ({
          id: s.payslip_id,
          onClick: () => open(s.month),
          label: `Open the ${monthName(s.month)} payslip`,
          c: [
            { v: monthName(s.month), sort: s.month },
            { v: rupees(s.gross), mono: true, sort: num(s.gross) },
            { v: rupees(s.deductions), mono: true, tone: 'warn', sort: num(s.deductions) },
            { raw: <div className="v mono ok font-[650]">{rupees(s.net)}</div>, sort: num(s.net) },
            {
              raw: (
                <Btn
                  variant="outline"
                  size="sm"
                  aria-label={`Download the ${monthName(s.month)} payslip`}
                  onClick={() =>
                    void loadMyPayslip(s.payslip_id).then((out) => {
                      toast(out.error ?? (out.value ? downloadPayslip(out.value, tenant.name) : 'The payslip could not be read.'))
                    })
                  }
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
