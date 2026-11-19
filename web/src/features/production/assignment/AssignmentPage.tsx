import { useSearch } from '@tanstack/react-router'
import { Chip } from '@/shared/ui/Chip'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { useGo } from '@/shared/hooks/useGo'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useLevels } from '@/domain/assignment/levels'
import { useRules } from '@/domain/assignment/RulesProvider'
import { LiveTab } from '@/features/production/assignment/tabs/LiveTab'
import { RulesTab } from '@/features/production/assignment/tabs/RulesTab'
import { LevelsTab } from '@/features/production/assignment/tabs/LevelsTab'
import { openExceptions, useOrderState } from '@/domain/orders/orders'
import { useSession } from '@/domain/auth/SessionProvider'

type AssignTab = 'Placed today' | 'Rules' | 'Levels'

const TABS: AssignTab[] = ['Placed today', 'Rules', 'Levels']
const isTab = (t?: string): t is AssignTab => !!t && (TABS as string[]).includes(t)

function Assignment() {
  const { tab: tabParam } = useSearch({ from: '/settings/$section' })
  const navigate = useGo()
  const tab: AssignTab = isTab(tabParam) ? tabParam : 'Placed today'
  const setTab = (t: AssignTab) =>
    navigate({ to: '/settings/$section', params: { section: 'assignment' }, search: t === 'Placed today' ? {} : { tab: t }, replace: true })
  const onTab = (t: 'Exceptions' | 'Rules' | 'Levels') => (t === 'Exceptions' ? navigate({ to: '/team', search: { tab: 'place' } }) : setTab(t))
  const { me } = useSession()
  const { coverageGaps } = useLevels(me)
  const { board, rules } = useRules()

  useOrderState()
  const exc = openExceptions()
  const gaps = coverageGaps().length

  return (
    <>
      <PageHead
        title="Work rules"
        sub={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Chip kind="v">Placing as orders arrive</Chip>
            {`${exc.length} need a person`}
          </span>
        }
        tabs={<Tabs id="assign" tabs={['Placed today', 'Rules', ['Levels', gaps || null]]} value={tab} onChange={setTab} />}
      />

      <TabPanel id="assign" index={TABS.indexOf(tab)}>
        {tab === 'Placed today' ? <LiveTab board={board} rules={rules} onTab={onTab} /> : null}
        {tab === 'Rules' ? <RulesTab board={board} onTab={onTab} /> : null}
        {tab === 'Levels' ? <LevelsTab /> : null}
      </TabPanel>
    </>
  )
}

export default function AssignmentRoute() {
  return (
    <RequireCap cap="assign">
      <Assignment />
    </RequireCap>
  )
}
