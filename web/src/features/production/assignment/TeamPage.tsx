import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useRules } from '@/domain/assignment/RulesProvider'
import { useAssignmentWrites, useAssignmentWritesPending } from '@/domain/assignment/useAssignmentServer'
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
import { checkedDepts, oldTeam, tabOf, TEAM_TABS, type TeamTab } from './team'
import { TeamLoad } from './TeamLoad'
import { TeamNow } from './TeamNow'
import { TeamPlace } from './TeamPlace'
import { WorkMonitor } from './WorkMonitor'
import { TeamExport } from './teamExport'
import { Btn } from '@/shared/ui/Button'

const PLACE = TEAM_TABS[2]?.[1] ?? ''

function Team({ server, waiting, desks, first, fault }: { server: boolean; waiting: number; desks: readonly string[]; first: RowAction[]; fault: string | null }) {
  const { me, can } = useSession()
  const { tab: asked } = useSearch({ from: '/team' })
  const navigate = useGo()
  const lead = can('assign')
  const tab: TeamTab = lead ? tabOf(asked) : 'now'
  const setTab = (label: string) => {
    const next = tabOf(label)
    navigate({ to: '/team', search: next === 'now' ? {} : { tab: next }, replace: true })
  }
  const exportRun = useRef<(() => void) | null>(null)
  const [canExport, setCanExport] = useState(false)
  const exporter = useMemo(() => ({ run: exportRun, ready: setCanExport }), [])
  const more: RowAction[] = [
    ...first,
    ...(mayVisit(me, 'hiring') ? [{ label: 'Hiring', onSelect: () => navigate({ to: '/hiring' }) }] : []),
  ]

  return (
    <TeamExport.Provider value={exporter}>
      <PageHead
        title={!lead && desks.length === 1 ? `${desks[0] ?? ''} desk` : 'Team'}
        sub={server ? 'See each staff member’s work and availability today. It refreshes every minute.' : 'See each staff member’s work and availability today.'}
        more={lead ? more : undefined}
        actions={tab === 'now' ? <Btn variant="outline" disabled={!canExport} why="There is nobody on the team list to export yet." onClick={() => exportRun.current?.()}>Export CSV</Btn> : undefined}
        tabs={
          lead ? (
            <Tabs
              id="team"
              tabs={TEAM_TABS.map(([k, l]): string | [string, number | null] => (k === 'place' ? [l, waiting || null] : l))}
              value={TEAM_TABS.find(([k]) => k === tab)?.[1] ?? PLACE}
              onChange={setTab}
            />
          ) : undefined
        }
      />
      <Fault text={fault} />
      {lead ? (
        <TabPanel id="team" index={TEAM_TABS.findIndex(([k]) => k === tab)}>
          {tab === 'now' ? <TeamNow /> : tab === 'load' ? <TeamLoad /> : tab === 'monitor' ? <WorkMonitor /> : <TeamPlace />}
        </TabPanel>
      ) : (
        <TeamNow />
      )}
    </TeamExport.Provider>
  )
}

const AGAIN = 'Give out today’s work again'

const nobodyLine = (n: number): string => (n ? `${n} ${n === 1 ? 'order can' : 'orders can'} start with nobody on ${n === 1 ? 'it' : 'them'}.` : 'every order that can start has a person.')

function ServerTeam() {
  const { toast } = useUi()
  const desk = useDesk()
  const nobody = useServerNobody()
  const writes = useAssignmentWrites()
  const busy = useAssignmentWritesPending()
  const [fault, refuse] = useRefusal()
  const again = async () => {
    const out = await writes.replace()
    if (out.error) {
      refuse(out.error)
      return
    }
    refuse(null)
    const r = out.value
    toast({ tone: 'info', title: 'Today’s work given out again', rec: 'Re-run', ...(r ? { text: `${r.placed} placed, ${r.replaced} moved, ${r.kept} kept.` } : {}) })
  }
  return (
    <Team
      server
      waiting={nobody.data?.orders ?? 0}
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
      title: 'Give out today’s work again?',
      body: 'Today’s arrivals are placed again from the start, with the rules as they stand now. The counts on every tab follow the new result.',
      confirm: AGAIN,
      cancel: 'Not now',
      onConfirm: () => {
        book.rerun()
        toast({
          tone: 'info',
          title: 'Today’s work given out again',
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
