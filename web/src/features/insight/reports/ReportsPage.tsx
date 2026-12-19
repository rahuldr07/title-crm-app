import { useGo } from '@/shared/hooks/useGo'
import { useSearch } from '@tanstack/react-router'
import { Btn } from '@/shared/ui/Button'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { Seg } from '@/shared/ui/Seg'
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
import { useVariant } from '@/shared/lib/appearance'
import { useReportExporter } from './reportExport'
import { useOrderBook } from '@/domain/orders/orderBook'
import { ServerReports } from './server/ServerReports'
import { DAY_VIEWS, REPORT_TABS, TAB_INTRO, WORK_VIEWS, chosenTab, dayOf, periodText, rangeOf, rangeParam, reportSearch, tabOf, type ReportTab } from './reportView'
import { blockedBy } from '@/shared/lib/buttonProps'
import type { RangeState } from '@/shared/lib/range'
import { TZ, iso } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { ReportPeriod } from './ReportPeriod'

function Reports() {
  const search = useSearch({ from: '/reports' })
  const { sw, dw, focus } = search
  const navigate = useGo()
  const { can } = useSession()
  const reference = useVariant() === 'reference'
  const tabs = REPORT_TABS.filter((t) => t !== 'Money' || can('pricing'))
  const { tab, sub } = tabOf(search.tab, search.sub, can('pricing'))
  const views = tab === 'Day' ? DAY_VIEWS : tab === 'Work' ? WORK_VIEWS : null
  const view = views ? chosenTab(sub, views) : undefined
  const dept = dw === 'all' ? undefined : dw
  const person = sw === 'all' ? undefined : sw
  const { toast } = useUi()
  const today = iso(now())
  const given = dayOf(search.day)
  const day = given ?? today
  const range = rangeOf(search.range)
  const kept = rangeParam(range)
  const period = { ...(given ? { day: given } : {}), ...(kept ? { range: kept } : {}) }
  const setDay = (d: string) => navigate({ to: '/reports', search: { ...search, day: d === today ? undefined : d }, replace: true })
  const setRange = (r: RangeState) => navigate({ to: '/reports', search: { ...search, range: rangeParam(r) }, replace: true })

  const go = (next: ReportTab, pick: { sub?: string | undefined; sw?: string; dw?: string } = {}) =>
    navigate({ to: '/reports', search: { ...reportSearch(next, 'Day', pick), ...period } })
  const openStaff = (id?: string) => go('Work', id ? { sw: id } : {})

  const needsHistory = tab === 'Turnaround' || tab === 'Quality'
  const history = useDeliveries()
  const qc = useQcLog()

  const exporter = useReportExporter()
  const exportTab = () => {
    if (!exporter || !can('reports.export')) return
    const { name, rows } = exporter()
    const out = downloadCSV(csvName(name), rows)
    toast({ title: out.name, rec: `${tab} report`, text: `${out.rows.length - 1} rows` })
  }

  if (needsHistory && (history.isError || qc.isError)) {
    return (
      <>
        <PageHead title="Reports" />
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
        sub={`${periodText(tab, day, range)} · order times in ${TZ}`}
        actions={
          (reference && tab === 'Day') || can('reports.export') ? (
          <>
            {reference && tab === 'Day' ? <ReportPeriod tab={tab} day={day} onDay={setDay} range={range} onRange={setRange} /> : null}
            {can('reports.export') ? (
              <Btn variant="outline" onClick={exportTab} {...blockedBy(loading && 'The report is still loading.', !exporter && 'This report has nothing to export.')}>
                {reference ? 'Export CSV' : 'Export'}
              </Btn>
            ) : null}
          </>
          ) : undefined
        }
        tabs={<Tabs id="reports" tabs={tabs} value={tab} onChange={(t) => go(t)} />}
      />

      <TabPanel id="reports" index={tabs.indexOf(tab)}>
        {reference ? null : <ReportPeriod tab={tab} day={day} onDay={setDay} range={range} onRange={setRange} />}
        {views && view ? (
          <div className="mb-3">
            <Seg label="View" options={views.map((v) => [v, !reference && v === 'Assigned' ? 'Given out' : v] as const)} value={view} onChange={(v) => go(tab, { sub: v === views[0] ? undefined : v })} />
          </div>
        ) : null}
        {reference ? <p className="mb-3 text-ink2">{TAB_INTRO[tab]}</p> : null}
        {!reference || tab === 'Day' ? null : <ReportPeriod tab={tab} day={day} onDay={setDay} range={range} onRange={setRange} />}
        {view === 'Received' ? <Received day={day} initialFocus={focus} /> : null}
        {view === 'Assigned' ? <Assigned day={day} onOpenStaff={() => openStaff()} /> : null}
        {view === 'By person' ? <ByStaff key={person ?? 'all'} initial={person} /> : null}
        {view === 'By department' ? <ByDepartment key={dept ?? 'all'} initial={dept} initialFocus={focus} onOpenStaff={openStaff} /> : null}

        {tab === 'Turnaround' ? <Turnaround deliveries={history.data ?? []} loading={loading} range={range} onRange={setRange} /> : null}

        {tab === 'Money' && can('pricing') ? <MoneyTab /> : null}

        {tab === 'Quality' ? (
          <Quality deliveries={history.data ?? []} log={qc.data ?? []} loading={loading} range={range} onRange={setRange} />
        ) : null}
      </TabPanel>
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
