import { useGo } from '@/shared/hooks/useGo'
import { useSearch } from '@tanstack/react-router'
import { Btn } from '@/shared/ui/Button'
import { PageHead } from '@/shared/ui/PageHead'
import { Tabs } from '@/shared/ui/Tabs'
import { RequireCap } from '@/shared/ui/RequireCap'
import { LoadFailed } from '@/shared/ui/ErrorBoundary'
import { useUi } from '@/shared/ui/UiProvider'
import { useDeliveries } from '@/shared/hooks/useDeliveries'
import { useQcLog } from '@/shared/hooks/useQcLog'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { Received } from './day/Received'
import { Assigned } from './day/Assigned'
import { Turnaround } from './turnaround/Turnaround'
import { ByStaff } from './work/ByStaff'
import { ByDepartment } from './work/ByDepartment'
import { Quality } from './quality/Quality'
import { MoneyTab } from './money/MoneyTab'
import { useSession } from '@/domain/auth/SessionProvider'
import { useReportExporter } from './reportExport'
import { useOrderBook } from '@/domain/orders/orderBook'
import { ServerReports } from './server/ServerReports'
import { SEED_TABS, reportSearch, seedTab, type SeedTab } from './reportView'
import { blockedBy } from '@/shared/lib/buttonProps'

function Reports() {
  const { tab: tabParam, sw, dw, focus } = useSearch({ from: '/reports' })
  const navigate = useGo()
  const { can } = useSession()
  const tabs = SEED_TABS.filter((t) => t !== 'Money' || can('pricing'))
  const tab = seedTab(tabParam, can('pricing'))
  const dept = dw === 'all' ? undefined : dw
  const person = sw === 'all' ? undefined : sw
  const { toast } = useUi()

  const go = (next: SeedTab, pick: { sw?: string; dw?: string } = {}) =>
    navigate({ to: '/reports', search: reportSearch(next, 'Received', pick) })
  const openDept = (d: string) => go('By department', { dw: d })
  const openStaff = (id: string) => go('By staff', { sw: id })

  const needsHistory = tab === 'Turnaround' || tab === 'Quality'
  const history = useDeliveries()
  const qc = useQcLog()

  const exporter = useReportExporter()
  const exportTab = () => {
    if (!exporter) return
    const { name, rows } = exporter()
    const out = downloadCSV(csvName(name), rows)
    toast({ title: out.name, rec: `${tab} report`, text: `${out.rows.length - 1} rows` })
  }

  if (needsHistory && (history.isError || qc.isError)) {
    return (
      <>
        <PageHead title="Reports" sub="Everything about the day in one place." />
        <LoadFailed
          what={history.isError ? 'The delivery history' : 'The QC log'}
          error={history.error ?? qc.error}
          onRetry={() => {
            void history.refetch()
            void qc.refetch()
          }}
        />
      </>
    )
  }

  const loading = needsHistory && (history.isPending || qc.isPending)

  return (
    <>
      <PageHead
        title="Reports"
        sub="Everything about the day in one place — what came in, who it went to, how fast, and how good."
        actions={
          <Btn variant="outline" onClick={exportTab} {...blockedBy(loading && 'The report is still loading.', !exporter && 'This report has nothing to export.')}>
            Export
          </Btn>
        }
      />

      <Tabs tabs={tabs} value={tab} onChange={(t) => go(t)}>
        {tab === 'Received' ? <Received initialFocus={tabParam === 'Received' ? focus : undefined} /> : null}
        {tab === 'Assigned' ? <Assigned onOpenStaff={() => go('By staff')} /> : null}
        {tab === 'By staff' ? (
          <ByStaff key={person ?? 'all'} initial={person} onOpenDept={openDept} />
        ) : null}
        {tab === 'By department' ? (
          <ByDepartment
            key={dept ?? 'all'}
            initial={dept}
            initialFocus={tabParam === 'By department' ? focus : undefined}
            onOpenStaff={openStaff}
          />
        ) : null}

        {tab === 'Turnaround' ? <Turnaround deliveries={history.data ?? []} loading={loading} /> : null}

        {tab === 'Money' && can('pricing') ? <MoneyTab /> : null}

        {tab === 'Quality' ? (
          <Quality deliveries={history.data ?? []} log={qc.data ?? []} loading={loading} />
        ) : null}
      </Tabs>
    </>
  )
}

function ReportsSwitch() {
  const server = useOrderBook().server
  return server ? <ServerReports /> : <Reports />
}

export default function ReportsRoute() {
  return (
    <RequireCap cap="all">
      <ReportsSwitch />
    </RequireCap>
  )
}
