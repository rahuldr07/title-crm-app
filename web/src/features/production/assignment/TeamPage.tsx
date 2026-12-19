import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useRules } from '@/domain/assignment/RulesProvider'
import { useAssignmentWrites, useAssignmentWritesPending, useMayGiveOut, useWaiting } from '@/domain/assignment/useAssignmentServer'
import { useServerNobody } from '@/domain/assignment/useServerNobody'
import { useSession } from '@/domain/auth/SessionProvider'
import { mayVisit } from '@/domain/auth/permissions'
import { useDepartments } from '@/domain/company/departments'
import { useExceptionCount } from '@/domain/orders/orderCounts'
import { seedNobody } from '@/domain/orders/unplaced'
import { now } from '@/shared/lib/clock'
import { useDesk } from '@/domain/orders/useDesk'
import { useGo } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useConfirm } from '@/shared/ui/Confirm'
import { Fault } from '@/shared/ui/Fault'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import type { RowAction } from '@/shared/ui/RowActions'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { useUi } from '@/shared/ui/UiProvider'
import { useVariant } from '@/shared/lib/appearance'
import { ServerGiveOut } from './server/ServerGiveOut'
import { ServerGiven } from './server/ServerGiven'
import { SeedGiven } from './SeedGiven'
import { checkedDepts, oldTeam, tabOf, teamTabs, type TeamTab } from './team'
import { TeamLoad } from './TeamLoad'
import { TeamLoad as OriginalTeamLoad } from './original/TeamLoad'
import { TeamNow } from './TeamNow'
import { TeamPlace } from './TeamPlace'
import { WorkMonitor } from './WorkMonitor'
import { TeamExport } from './teamExport'
import { Btn } from '@/shared/ui/Button'

function Team({ server, waiting, give = null, desks, first, fault }: { server: boolean; waiting: number; give?: number | null; desks: readonly string[]; first: RowAction[]; fault: string | null }) {
  const { me, can } = useSession()
  const { tab: asked } = useSearch({ from: '/team' })
  const navigate = useGo()
  const reference = useVariant() === 'reference'
  const lead = can('assign')
  const tabs = teamTabs(reference).filter(([k]) => k !== 'give' || give !== null)
  const want = tabOf(asked)
  const tab: TeamTab = lead && tabs.some(([k]) => k === want) ? want : 'now'
  const setTab = (label: string) => {
    const next = tabOf(label)
    navigate({ to: '/team', search: next === 'now' ? {} : { tab: next }, replace: true })
  }
  const exportRun = useRef<(() => void) | null>(null)
  const [canExport, setCanExport] = useState(false)
  const exporter = useMemo(() => ({ run: exportRun, ready: setCanExport }), [])
  const exportsHere = !reference && tab === 'now'
  const exportItem: RowAction[] = exportsHere ? [{ label: 'Export the list as CSV', refused: canExport ? null : 'There is nobody on the team list to export yet.', onSelect: () => exportRun.current?.() }] : []
  const more: RowAction[] = [
    ...first,
    ...(mayVisit(me, 'hiring') ? [{ label: 'Hiring', onSelect: () => navigate({ to: '/hiring' }) }] : []),
    ...exportItem,
  ]

  return (
    <TeamExport.Provider value={exporter}>
      <PageHead
        title={!lead && desks.length === 1 ? `${desks[0] ?? ''} desk` : 'Team'}
        sub={reference ? (server ? 'See each staff member’s work and availability today. It refreshes every minute.' : 'See each staff member’s work and availability today.') : server ? 'Who is working on what right now. It refreshes every minute.' : 'Who has what today, from the orders as they stand.'}
        more={lead ? more : exportsHere ? exportItem : undefined}
        actions={reference && tab === 'now' ? <Btn variant="outline" disabled={!canExport} why="There is nobody on the team list to export yet." onClick={() => exportRun.current?.()}>Export CSV</Btn> : undefined}
        tabs={
          lead ? (
            <Tabs
              id="team"
              tabs={tabs.map(([k, l]): string | [string, number | null] => (k === 'place' ? [l, waiting || null] : k === 'give' ? [l, give || null] : l))}
              value={tabs.find(([k]) => k === tab)?.[1] ?? tabs.find(([k]) => k === 'place')?.[1] ?? ''}
              onChange={setTab}
            />
          ) : undefined
        }
      />
      <Fault text={fault} />
      {lead ? (
        <TabPanel id="team" index={tabs.findIndex(([k]) => k === tab)}>
          {tab === 'now' ? <TeamNow /> : tab === 'load' ? (reference ? <TeamLoad /> : <OriginalTeamLoad />) : tab === 'give' ? <ServerGiveOut /> : tab === 'given' ? (server ? <ServerGiven /> : <SeedGiven />) : tab === 'monitor' ? <WorkMonitor /> : <TeamPlace />}
        </TabPanel>
      ) : (
        <TeamNow />
      )}
    </TeamExport.Provider>
  )
}

const AGAIN = 'Place today’s work again'

const nobodyLine = (n: number): string => (n ? `${n} ${n === 1 ? 'order can' : 'orders can'} start with nobody on ${n === 1 ? 'it' : 'them'}.` : 'every order that can start has a person.')

function ServerTeam() {
  const { toast } = useUi()
  const desk = useDesk()
  const nobody = useServerNobody()
  const writes = useAssignmentWrites()
  const busy = useAssignmentWritesPending()
  const [fault, refuse] = useRefusal()
  const mayGive = useMayGiveOut()
  const toGive = useWaiting().data?.total ?? 0
  const again = async () => {
    const out = await writes.replace()
    if (out.error) {
      refuse(out.error)
      return
    }
    refuse(null)
    const r = out.value
    toast({ tone: 'info', title: 'Today’s work placed again', rec: 'Re-run', ...(r ? { text: `${r.placed} placed, ${r.replaced} moved, ${r.kept} kept.` } : {}) })
  }
  return (
    <Team
      server
      waiting={nobody.data?.orders ?? 0}
      give={mayGive ? toGive : null}
      desks={(desk.data?.departments ?? []).map((d) => d.name)}
      first={[{ label: AGAIN, refused: busy ? 'A change to who has what is still being saved. Try again in a moment.' : null, onSelect: () => void again() }]}
      fault={fault}
    />
  )
}

function SeedTeam() {
  const { me } = useSession()
  useExceptionCount()
  const { toast } = useUi()
  const navigate = useGo()
  const ask = useConfirm()
  const book = useRules()
  const depts = useDepartments()
  const again = () =>
    ask({
      intent: 'check',
      title: 'Place today’s work again?',
      body: 'Today’s arrivals are placed again from the start, with the rules as they stand now. The counts on every tab follow the new result.',
      confirm: AGAIN,
      cancel: 'Not now',
      onConfirm: () => {
        book.rerun()
        toast({
          tone: 'info',
          title: 'Today’s work placed again',
          rec: 'Re-run',
          text: `${book.board.run.assigns.filter((a) => a.today).length} placed, ${nobodyLine(seedNobody(now()).startNow)}`,
        })
      },
    })
  return (
    <Team
      server={false}
      waiting={seedNobody(now()).startNow}
      desks={checkedDepts(me, depts).map((d) => d.n)}
      first={[
        { label: 'How work is given out', onSelect: () => navigate({ to: '/settings/$section', params: { section: 'assignment' }, search: { tab: 'Rules' } }) },
        { label: AGAIN, onSelect: again },
      ]}
      fault={null}
    />
  )
}

function TeamPage() {
  const { part, tab } = useSearch({ from: '/team' })
  const navigate = useGo()
  const server = useSession().authority === 'server'
  const old = !!oldTeam(part, tab)
  useEffect(() => {
    const to = oldTeam(part, tab)
    if (to) navigate({ ...to, replace: true })
  }, [part, tab, navigate])
  if (old) return null
  return server ? <ServerTeam /> : <SeedTeam />
}

export default function TeamRoute() {
  const { me } = useSession()
  return mayVisit(me, 'team') ? <TeamPage /> : <RequireCap cap="assign" words="assign work or check a stage">{null}</RequireCap>
}
