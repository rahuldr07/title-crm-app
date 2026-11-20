import { useSearch } from '@tanstack/react-router'
import { Chip } from '@/shared/ui/Chip'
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
import { LinkButton } from '@/shared/ui/Button'
import type { Exception } from '@/domain/assignment/engine'

type AssignTab = 'Placed today' | 'Rules' | 'Levels'

const WHY: Record<Exception['why'], string> = {
  unplaced: 'not run through the rules yet',
  capacity: 'everyone left is at their daily target',
  unavailable: 'nobody in the department is in',
  coverage: 'nobody left covers the county',
  'no-dept': 'no department does the stage',
  self: 'only the person who did the paired stage is left',
}

const mostlyWhy = (exc: readonly Exception[]): string | null => {
  const by = new Map<Exception['why'], number>()
  for (const e of exc) by.set(e.why, (by.get(e.why) ?? 0) + 1)
  const top = [...by].sort((a, b) => b[1] - a[1])[0]
  return top ? WHY[top[0]] : null
}

const TABS: AssignTab[] = ['Rules', 'Levels', 'Placed today']
const isTab = (t?: string): t is AssignTab => !!t && (TABS as string[]).includes(t)

function Assignment() {
  const { tab: tabParam } = useSearch({ strict: false })
  const navigate = useGo()
  const tab: AssignTab = isTab(tabParam) ? tabParam : 'Rules'
  const setTab = (t: AssignTab) =>
    navigate({ to: '/settings/$section', params: { section: 'assignment' }, search: t === 'Rules' ? {} : { tab: t }, replace: true })
  const onTab = (t: 'Exceptions' | 'Rules' | 'Levels') => (t === 'Exceptions' ? navigate({ to: '/team', search: { tab: 'place' } }) : setTab(t))
  const { me } = useSession()
  const { coverageGaps } = useLevels(me)
  const { board, rules } = useRules()

  useOrderState()
  const exc = openExceptions()
  const gaps = coverageGaps().length

  return (
    <>
      <p className="m-0 inline-flex flex-wrap items-center gap-2 text-13">
        <Chip kind="v">Placing as orders arrive</Chip>
        {exc.length ? (
          <>
            {`${exc.length} waiting for a person${mostlyWhy(exc) ? `, mostly because ${mostlyWhy(exc)}` : ''}.`}
            <LinkButton className="pointer-coarse:min-h-11 max-sm:min-h-11" onClick={() => navigate({ to: '/team', search: { tab: 'place' } })}>
              Open Team
            </LinkButton>
          </>
        ) : (
          'Every stage has a person.'
        )}
      </p>
      <Tabs id="assign" tabs={['Rules', ['Levels', gaps || null], 'Placed today']} value={tab} onChange={setTab} />

      <TabPanel id="assign" index={TABS.indexOf(tab)}>
        <div className="flex flex-col gap-(--stack)">
          {tab === 'Rules' ? <RulesTab board={board} onTab={onTab} /> : null}
          {tab === 'Levels' ? <LevelsTab /> : null}
          {tab === 'Placed today' ? <LiveTab board={board} rules={rules} onTab={onTab} /> : null}
        </div>
      </TabPanel>
    </>
  )
}

export default function AssignmentRulesSection() {
  return (
    <RequireCap cap="assign">
      <Assignment />
    </RequireCap>
  )
}
