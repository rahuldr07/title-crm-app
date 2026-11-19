import { useSearch } from '@tanstack/react-router'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { useGo } from '@/shared/hooks/useGo'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { useLevels } from '@/domain/assignment/levels'
import { useRules } from '@/domain/assignment/RulesProvider'
import { LiveTab } from '@/features/production/assignment/tabs/LiveTab'
import { ExceptionsTab } from '@/features/production/assignment/tabs/ExceptionsTab'
import { CapacityTab } from '@/features/production/assignment/tabs/CapacityTab'
import { RulesTab } from '@/features/production/assignment/tabs/RulesTab'
import { LevelsTab } from '@/features/production/assignment/tabs/LevelsTab'
import { openExceptions, useOrderState } from '@/domain/orders/orders'
import { useSession } from '@/domain/auth/SessionProvider'
import { useAssignmentOnServer } from '@/domain/assignment/useAssignmentServer'
import { ServerAssignment } from '@/features/production/assignment/server/ServerAssignment'

type AssignTab = 'Live' | 'Exceptions' | 'Capacity' | 'Rules' | 'Levels'

const TABS: AssignTab[] = ['Live', 'Exceptions', 'Capacity', 'Rules', 'Levels']
const isTab = (t?: string): t is AssignTab => !!t && (TABS as string[]).includes(t)

function Assignment() {
  const { tab: tabParam } = useSearch({ from: '/team' })
  const navigate = useGo()
  const tab: AssignTab = isTab(tabParam) ? tabParam : 'Live'
  const setTab = (t: AssignTab) =>
    navigate({ to: '/team', search: t === 'Live' ? { part: 'assign' } : { part: 'assign', tab: t }, replace: true })
  const { toast } = useUi()
  const ask = useConfirm()
  const { me } = useSession()
  const { coverageGaps } = useLevels(me)
  const book = useRules()
  const { board, rules } = book

  useOrderState()
  const exc = openExceptions()
  const gaps = coverageGaps().length

  return (
    <>
      <PageHead
        band
        title="Assignment"
        sub={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Chip kind="v">Placing as orders arrive</Chip>
            {`${exc.length} need a person`}
          </span>
        }
        actions={
          <Btn
            variant="outline"
            onClick={() =>
              ask({
                intent: 'check',
                title: 'Re-run today’s placement?',
                body: 'The engine places today’s arrivals again from the start, with the rules as they stand now. The counts on every tab follow the new result.',
                confirm: 'Re-run placement',
                cancel: 'Not now',
                onConfirm: () => {
              book.rerun()
              toast({
                tone: 'info',
                title: 'Re-run finished',
                rec: 'Re-run',
                text: `${book.board.run.assigns.filter((a) => a.today).length} placed, ${openExceptions().length} need a person.`,
              })
                },
              })
            }
          >
            Re-run today’s placement
          </Btn>
        }
        tabs={
          <Tabs
            id="assign"
            tabs={['Live', ['Exceptions', exc.length || null], 'Capacity', 'Rules', ['Levels', gaps || null]]}
            value={tab}
            onChange={setTab}
          />
        }
      />

      <TabPanel id="assign" index={TABS.indexOf(tab)}>
        {tab === 'Live' ? <LiveTab board={board} rules={rules} onTab={setTab} /> : null}
        {tab === 'Exceptions' ? <ExceptionsTab board={board} onTab={setTab} /> : null}
        {tab === 'Capacity' ? <CapacityTab board={board} /> : null}
        {tab === 'Rules' ? <RulesTab board={board} onTab={setTab} /> : null}
        {tab === 'Levels' ? <LevelsTab /> : null}
      </TabPanel>
    </>
  )
}

export default function AssignmentRoute() {
  const onServer = useAssignmentOnServer()
  return (
    <RequireCap cap="assign">
      {onServer ? <ServerAssignment /> : <Assignment />}
    </RequireCap>
  )
}
