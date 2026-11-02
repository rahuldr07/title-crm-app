import { useMemo } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { focusSection } from '@/shared/ui/focus'
import { LoanCard } from './LoanCard'
import { useSession } from '@/domain/auth/SessionProvider'
import { PAYMONTHS } from '@/data/hrms'
import { useRuns } from '@/domain/payroll/payruns'
import { payslipOf, ytd } from '@/domain/payroll/payroll'
import { fyOfPayMonth } from '@/domain/payroll/fiscalYear'
import { inr } from '@/domain/company/money'
import { usePayslipDownloads } from './usePayslipDownloads'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { ServerMyPayslips } from './server/ServerMyPayslips'

function SeedMyPayslips() {
  const { me } = useSession()
  const navigate = useGo()
  const download = usePayslipDownloads()

  const runs = useRuns()
  const published = useMemo(() => PAYMONTHS.filter((m) => runs[m]?.published).reverse(), [runs])
  const pending = useMemo(() => PAYMONTHS.filter((m) => !runs[m]?.published), [runs])

  const openPayslip = (month: string) =>
    navigate({ to: '/payslips/$personId', params: { personId: me.id }, search: { m: month } })

  if (!me.ctc) {
    return (
      <>
        <PageHead title="My payslips" />
        <Card padded className="max-w-140">
          <Note plain size="body" margin={0}>
            There is no salary on your record yet, so no payslip has been produced. Whoever runs
            payroll can set it.
          </Note>
        </Card>
      </>
    )
  }

  const newest = published[0]
  const latest = newest ? payslipOf(me, newest) : null
  const year = newest ? ytd(me, newest) : null

  return (
    <>
      <PageHead
        title="My payslips"
        sub={`${me.n} · ${published.length} published`}
        actions={newest ? <Btn onClick={() => openPayslip(newest)}>Open {newest}</Btn> : undefined}
      />

      {latest && year && newest ? (
        <Kpis>
          <Kpi
            title="Last net pay"
            value={inr(latest.net)}
            valueTone="ok"
            valueSize="var(--t-h1)"
            detail={newest}
            chevron
            hint="Open that payslip"
            onClick={() => openPayslip(newest)}
          />
          <Kpi
            title="Gross that month"
            value={inr(latest.gross)}
            valueSize="var(--t-h1)"
            detail="before deductions"
            chevron
            hint="Open that payslip"
            onClick={() => openPayslip(newest)}
          />
          <Kpi
            title="Deducted this year"
            value={inr(year.ded)}
            valueTone="warn"
            valueSize="var(--t-h1)"
            detail={`of which ${inr(year.tds)} tax`}
          />
          <Kpi
            title="Received this year"
            value={inr(year.net)}
            valueSize="var(--t-h1)"
            detail={`${year.months} month${year.months === 1 ? '' : 's'} of ${fyOfPayMonth(newest)}`}
            chevron
            hint="Month by month"
            onClick={() => focusSection('mpList')}
          />
        </Kpis>
      ) : null}

      <LoanCard personId={me.id} />

      <SectionHead id="mpList">Every payslip</SectionHead>

      <DataTable
        noun="payslips"
        min={760}
        cols={[
          { l: 'Month', w: 150, f: 0 },
          { l: 'Gross', w: 140, f: 0 },
          { l: 'Deductions', w: 140, f: 0 },
          { l: 'Net pay', w: 140, f: 0 },
          { l: '', sort: false },
        ]}
        rows={published.map((m) => {
          const s = payslipOf(me, m)
          return {
            id: m,
            onClick: () => openPayslip(m),
            label: `Open the ${m} payslip`,
            c: [
              {
                v: m,
                sort: PAYMONTHS.indexOf(m),
                s: s.a.lop ? `${s.a.lop} unpaid day${s.a.lop === 1 ? '' : 's'}` : null,
              },
              { v: inr(s.gross), mono: true, sort: s.gross },
              { v: inr(s.totalDed), mono: true, tone: 'warn', sort: s.totalDed },
              { raw: <div className="v mono ok font-[650]">{inr(s.net)}</div>, sort: s.net },
              {
                raw: (
                  <Btn
                    variant="outline"
                    size="sm"
                    aria-label={`Download the ${m} payslip`}
                    onClick={() => download.payslip(me, m)}
                  >
                    Download
                  </Btn>
                ),
              },
            ],
          }
        })}
        emptyText="Nothing published yet. A payslip appears here once payroll for its month is approved and released."
      />

      {pending.length ? (
        <Note top={10}>
          {pending.join(', ')} {pending.length === 1 ? 'is' : 'are'} not published yet.{' '}
          {pending.length === 1 ? 'It' : 'They'} will appear here once payroll is approved and
          released — you are not missing anything.
        </Note>
      ) : null}
    </>
  )
}

export default function MyPayslips() {
  const book = usePayrollBook()
  return <ServerScreen title="My payslips" needs={['payslips.own']} connected={book.server} server={<ServerMyPayslips />} seed={<SeedMyPayslips />} />
}
