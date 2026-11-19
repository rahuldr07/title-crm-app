import { useMemo } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
import { RequireCap } from '@/shared/ui/RequireCap'
import { PAYMONTHS } from '@/data/hrms'
import { runStateOf, useRuns } from '@/domain/payroll/payruns'
import { paidStaff, payTotals } from '@/domain/payroll/payroll'
import { usePayslipDownloads } from '@/shared/hooks/usePayslipDownloads'
import { latestPublished } from './payslips'
import { OnePersonTab } from '@/features/hrms/payslips/tabs/OnePersonTab'
import { ThisMonthTab } from '@/features/hrms/payslips/tabs/ThisMonthTab'
import { findPerson } from '@/domain/people/roster'
import { Note } from '@/shared/ui/Layout'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { ServerPayslips } from './server/ServerPayslips'

const TABS = ['This month', 'One person'] as const
type Tab = (typeof TABS)[number]

function Payslips() {
  const navigate = useGo()
  const runs = useRuns()
  const download = usePayslipDownloads()
  const search = useSearch({ from: '/payroll' })

  const people = useMemo(() => paidStaff(), [])

  const tab: Tab = TABS.includes(search.tab as Tab) ? (search.tab as Tab) : 'This month'
  const month = search.m && PAYMONTHS.includes(search.m) ? search.m : latestPublished(runs)
  const who = findPerson(people, search.p) ?? people[0]

  const setView = (next: { tab?: Tab; m?: string; p?: string }) =>
    navigate({
      to: '/payroll',
      search: (prev: Record<string, unknown>) => ({ ...prev, ...next }),
      replace: true,
    })

  const totals = useMemo(() => payTotals(month), [month])
  const run = runs[month]
  const publishedCount = useMemo(
    () => PAYMONTHS.filter((m) => runs[m]?.published).length,
    [runs],
  )

  if (!people.length) {
    return (
      <>
        <PageHead band title="Payslips" />
        <Card padded>
          <Note size="body" margin={0}>
            No active person has a salary on record, so there is nothing to pay and no payslip to
            produce. Set a CTC on someone’s record and they appear here from the next run.
          </Note>
          <div className="mt-3.5">
            <Btn onClick={() => navigate({ to: '/people' })}>Open the roster</Btn>
          </div>
        </Card>
      </>
    )
  }

  const sub =
    tab === 'One person'
      ? who
        ? `${who.n} · ${publishedCount} published payslip${publishedCount === 1 ? '' : 's'}`
        : 'Nobody on the payroll yet'
      : `${month} · ${
          run?.published
            ? `${totals.list.length} published`
            : `payroll is ${runStateOf(run?.state ?? 'draft')[0].toLowerCase()}`
        }`

  return (
    <>
      <PageHead
        band
        title="Payslips"
        sub={sub}
        actions={
          <>
            <Btn variant="outline" onClick={() => navigate({ to: '/payroll' })}>
              The run
            </Btn>
            {tab === 'This month' && run?.published ? (
              <Btn variant="outline" onClick={() => download.register(month, totals.list)}>
                Export all
              </Btn>
            ) : null}
          </>
        }
        tabs={<Tabs id="payslips" tabs={[...TABS]} value={tab} onChange={(t) => setView({ tab: t })} />}
      />

      <TabPanel id="payslips" index={TABS.indexOf(tab)}>
        {tab === 'This month' ? (
          <ThisMonthTab month={month} setMonth={(m) => setView({ m })} totals={totals} />
        ) : (
          <OnePersonTab who={who} people={people} onPick={(p) => setView({ p })} />
        )}
      </TabPanel>
    </>
  )
}

export default function PayslipsRoute() {
  const book = usePayrollBook()
  return (
    <ErrorBoundary what="Payslips">
      <ServerScreen
        title="Payslips"
        needs={['payroll.view']}
        connected={book.server}
        server={<ServerPayslips />}
        seed={
          <RequireCap cap="pricing" words="see everyone’s pay and payslips">
            <Payslips />
          </RequireCap>
        }
      />
    </ErrorBoundary>
  )
}
