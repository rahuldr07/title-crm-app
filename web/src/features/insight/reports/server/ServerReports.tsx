import { useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { PageHead } from '@/shared/ui/PageHead'
import { Select } from '@/shared/ui/Controls'
import { Seg, Tabs } from '@/shared/ui/Tabs'
import { FilterBar } from '@/shared/ui/FilterBar'
import { Fault } from '@/shared/ui/Fault'
import { useSession } from '@/domain/auth/SessionProvider'
import { istToday } from '@/domain/attendance/useAttendanceServer'
import { REPORT_DAYS, reportWindow, type ReportDays } from '@/domain/reports/reportWindow'
import { chosenTab, reportSearch } from '@/features/insight/reports/reportView'
import { ServerReport } from './ServerReport'
import { tabsFor, windowed } from './reportTabs'
import { useServerExport } from './useServerExport'

export function ServerReports() {
  const { can } = useSession()
  const navigate = useGo()
  const search = useSearch({ from: '/reports' })
  const tabs = tabsFor(can)
  const [days, setDays] = useState<ReportDays>('90')
  const [format, setFormat] = useState<'csv' | 'xlsx'>('csv')
  const exp = useServerExport()
  const title = chosenTab(search.tab, tabs.map((t) => t.title))
  const current = tabs.find((t) => t.title === title)
  if (!current) return null
  const window = windowed(current.kind) ? reportWindow(days, istToday()) : {}
  return (
    <>
      <PageHead
        title="Reports"
        sub="Everything about the day in one place — what came in, who it went to, how fast, and how good."
        actions={
          <>
            <Select
              label="Export format"
              value={format}
              onChange={setFormat}
              options={[
                ['csv', 'CSV'],
                ['xlsx', 'XLSX'],
              ]}
            />
            <Btn variant="outline" onClick={() => void exp.run(current.kind, format, window, current.title)} busy={exp.busy}>
              {exp.busy ? 'Preparing…' : 'Export'}
            </Btn>
          </>
        }
      />
      <Fault text={exp.fault} />
      {windowed(current.kind) ? (
        <FilterBar
          label="Date range"
          facets={<Seg label="Date range" options={REPORT_DAYS} value={days} onChange={setDays} />}
        />
      ) : null}
      <Tabs
        tabs={tabs.map((t) => t.title)}
        value={current.title}
        onChange={(t) => navigate({ to: '/reports', search: reportSearch(t, tabs[0]?.title ?? t) })}
      >
        <ServerReport key={current.kind} kind={current.kind} title={current.title} window={window} />
      </Tabs>
    </>
  )
}
