import { useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useSession } from '@/domain/auth/SessionProvider'
import { useGo } from '@/shared/hooks/useGo'
import { SkeletonPage } from '@/shared/ui/Skeleton'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { EmployeePerformance } from './EmployeePerformance'
import { firstView, type View } from './PerfControls'
import { TeamPerformance } from './TeamPerformance'
import { usePerf, type Perf } from './usePerf'

const TABS = [['employee', 'Employee performance'], ['team', 'Team performance']] as const

function Body({ perf }: { perf: Perf }) {
  const { can } = useSession()
  const { tab, p } = useSearch({ from: '/performance' })
  const navigate = useGo()
  const [view, setView] = useState<View>(() => firstView(perf))
  const [opened, setOpened] = useState<string>()
  const at = tab === 'team' ? 1 : 0
  const go = (next: 'employee' | 'team', id?: string) =>
    navigate({ to: '/performance', search: { ...(next === 'team' ? { tab: 'team' } : {}), ...(id ? { p: id } : {}) }, replace: true })
  return (
    <>
      <PageHead
        title="Performance"
        sub="See how each employee and the team are doing against their targets."
        tabs={<Tabs id="performance" tabs={TABS.map(([, l]) => l)} value={TABS[at]?.[1] ?? ''} onChange={(l) => go(TABS.find(([, x]) => x === l)?.[0] ?? 'employee', p)} />}
      />
      <TabPanel id="performance" index={at}>
        <div className="@container">
          {at === 1 ? (
            <TeamPerformance perf={perf} view={view} set={setView} admin={can('people')} onOpen={(id) => {
                setOpened(id)
                go('employee', id)
              }} />
          ) : (
            <EmployeePerformance perf={perf} view={view} set={setView} picked={p} pick={(id) => go('employee', id)} hikes={can('people')} opened={!!p && p === opened} />
          )}
        </div>
      </TabPanel>
    </>
  )
}

function Loaded() {
  const perf = usePerf()
  return perf.loading ? <SkeletonPage shape="dashboard" /> : <Body perf={perf} />
}

export default function PerformancePage() {
  const { can } = useSession()
  return (
    <RequireCap cap={can('people') ? 'people' : 'assign'}>
      <Loaded />
    </RequireCap>
  )
}
