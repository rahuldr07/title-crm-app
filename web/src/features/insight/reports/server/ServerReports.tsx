import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { Seg } from '@/shared/ui/Seg'
import { Fault } from '@/shared/ui/Fault'
import { useSession } from '@/domain/auth/SessionProvider'
import { istToday } from '@/domain/attendance/useAttendanceServer'
import { REPORT_DAYS, reportWindow, type ReportDays } from '@/domain/reports/reportWindow'
import type { ExportFormat } from '@/domain/reports/reports.api'
import { REPORT_TABS, chosenTab, reportSearch, tabOf } from '@/features/insight/reports/reportView'
import { ServerPeriod } from '@/features/insight/reports/ReportPeriod'
import { TZ } from '@/shared/lib/format'
import { ServerReport } from './ServerReport'
import { daysOf, tabsFor, windowed } from './reportTabs'
import { useServerExport } from './useServerExport'
import { useVariant } from '@/shared/lib/appearance'

export function ServerReports() {
  const reference = useVariant() === 'reference'
  const { can } = useSession()
  const navigate = useGo()
  const search = useSearch({ from: '/reports' })
  const kinds = tabsFor(can)
  const tabs = REPORT_TABS.filter((t) => kinds.some((k) => k.tab === t))
  const exp = useServerExport()
  const asked = tabOf(search.tab, search.sub, can('pricing'))
  const tab = chosenTab(asked.tab, tabs)
  const views = kinds.filter((k) => k.tab === tab)
  const current = views.find((k) => k.sub === asked.sub) ?? views[0]
  if (!tab || !current) return null
  const days = daysOf(search.range)
  const ranged = windowed(current.kind)
  const window = ranged ? reportWindow(days, istToday()) : {}
  const title = current.sub ?? current.tab
  const go = (next: string, pick: { sub?: string | undefined; days?: ReportDays } = {}) => {
    const d = pick.days ?? days
    navigate({ to: '/reports', search: { ...reportSearch(next, tabs[0] ?? next, { sub: pick.sub }), ...(d === '90' ? {} : { range: Number(d) }) }, replace: !!pick.days })
  }
  const kept = current.sub === views[0]?.sub ? undefined : current.sub
  const exportAs = (format: ExportFormat) => ({
    label: `Export as ${format.toUpperCase()}`,
    refused: exp.busy ? 'An export is already being prepared.' : null,
    onSelect: () => void exp.run(current.kind, format, window, title),
  })
  return (
    <>
      <PageHead
        title="Reports"
        sub={`${ranged ? REPORT_DAYS.find(([k]) => k === days)?.[1] : 'Orders open now'} · order times in ${TZ}`}
        actions={
          <Btn variant="outline" onClick={() => void exp.run(current.kind, 'csv', window, title)} busy={exp.busy}>
            {exp.busy ? 'Preparing…' : reference ? 'Export CSV' : 'Export'}
          </Btn>
        }
        more={[exportAs('csv'), exportAs('xlsx')]}
        tabs={<Tabs id="reports" tabs={tabs} value={tab} onChange={(t) => go(t)} />}
      />
      <Fault text={exp.fault} />
      <TabPanel id="reports" index={tabs.indexOf(tab)}>
        <ServerPeriod days={ranged ? days : null} onDays={(d) => go(tab, { sub: kept, days: d })} />
        {views.length > 1 ? (
          <div className="mb-3">
            <Seg
              label="View"
              options={views.map((k) => [k.sub ?? k.tab, k.sub ?? k.tab] as const)}
              value={title}
              onChange={(v) => go(tab, { sub: v === views[0]?.sub ? undefined : v })}
            />
          </div>
        ) : null}
        <ServerReport key={current.kind} kind={current.kind} title={title} window={window} />
      </TabPanel>
    </>
  )
}
