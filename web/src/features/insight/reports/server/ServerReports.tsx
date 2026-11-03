import { useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { PageHead } from '@/shared/ui/PageHead'
import { Select } from '@/shared/ui/Controls'
import { Seg, Tabs } from '@/shared/ui/Tabs'
import { FilterBar } from '@/shared/ui/FilterBar'
import { useSession } from '@/domain/auth/SessionProvider'
import { windowOf, type Span } from '@/domain/quality/qualityView'
import { chosenTab, reportSearch } from '@/features/insight/reports/reportView'
import { ServerReport } from './ServerReport'
import { tabsFor } from './reportTabs'
import { useServerExport } from './useServerExport'

const WINDOWS: readonly (readonly [Span, string])[] = [
  ['7', 'Last 7 days'],
  ['30', 'Last 30 days'],
  ['90', 'Last 90 days'],
]

export function ServerReports() {
  const { can } = useSession()
  const navigate = useGo()
  const search = useSearch({ from: '/reports' })
  const tabs = tabsFor(can)
  const [days, setDays] = useState<Span>('90')
  const [format, setFormat] = useState<'csv' | 'xlsx'>('csv')
  const exp = useServerExport()
  const title = chosenTab(search.tab, tabs.map((t) => t.title))
  const current = tabs.find((t) => t.title === title)
  if (!current) return null
  const window = windowOf(days)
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
      <FilterBar
        label="Date range"
        facets={<Seg label="Date range" options={WINDOWS} value={days} onChange={setDays} />}
      />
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
