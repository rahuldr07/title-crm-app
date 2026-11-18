import { useSearch } from '@tanstack/react-router'
import { useSession } from '@/domain/auth/SessionProvider'
import { mayVisit } from '@/domain/auth/permissions'
import { needsALook, overCheckpoint, teamCounts, teamView, timeSummary } from '@/domain/orders/desk'
import type { DeskPerson } from '@/domain/orders/desk.api'
import { stageLabel } from '@/domain/orders/orders.map'
import { useDesk, useTimeWorked } from '@/domain/orders/useDesk'
import { useGo } from '@/shared/hooks/useGo'
import { wallNow } from '@/shared/lib/clock'
import { spanText } from '@/shared/lib/format'
import { istClock, istDay, zoneLabel } from '@/shared/lib/ist'
import { Empty } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { DataTable } from '@/shared/ui/DataTable'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { personCell } from '@/shared/ui/WorkDesk'
import { labelOf, TEAM_VIEWS, teamState, teamTitle, viewOf } from './team'

const ago = (at: string, now: Date) => spanText(Math.abs(now.getTime() - new Date(at).getTime()))

function TeamPage() {
  const { account, authState } = useSession()
  const desk = useDesk()
  const time = useTimeWorked({ since: istDay(wallNow()) })
  const { view: param } = useSearch({ from: '/team' })
  const navigate = useGo()
  const now = wallNow()
  const view = viewOf(param)
  const zone = zoneLabel()
  const ready = desk.isSuccess
  const everyone = desk.data?.people ?? []
  const people = everyone.filter((p) => p.account_id !== account?.account_id)
  const me = everyone.find((p) => p.account_id === account?.account_id)
  const names = new Map((desk.data?.departments ?? []).map((d) => [d.id, d.name]))
  const counts = teamCounts(people, now)
  const open = (number: string) => navigate({ to: '/orders/$orderId', params: { orderId: number } })
  const setView = (label: string) => {
    const next = viewOf(label)
    navigate({ to: '/team', search: next === 'look' ? {} : { view: next }, replace: true })
  }

  if (authState !== 'authenticated' || (desk.isSuccess && people.length === 0)) {
    return (
      <>
        <PageHead band title="Team" />
        <Card>
          <Empty icon="◎">
            {me
              ? `Team lists the people whose work you check, and you check nobody’s. You are ${teamState(me, now)[0].toLowerCase()}${me.working ? ` on ${me.working.number}` : ''}.`
              : 'Team lists the people whose work you check. It reads from the server, and there is nobody to follow here.'}
          </Empty>
        </Card>
      </>
    )
  }

  const row = (p: DeskPerson) => {
    const w = p.working
    const [state, kind] = teamState(p, now)
    const late = overCheckpoint(p, now)
    const spent = timeSummary(time.data ?? [], p.account_id).seconds
    const planned = p.finished_today + p.to_do
    return {
      id: p.account_id,
      ...(needsALook(p, now) ? { tone: 'late' as const } : {}),
      search: [p.name, w?.number ?? '', w?.address ?? ''].join(' '),
      ...(w ? { onClick: () => open(w.number), label: `Open order ${w.number}, ${p.name}` } : {}),
      c: [
        personCell(p, names),
        w
          ? { v: `${w.number} · ${stageLabel(w.stage)}`, s: w.address, sort: w.number }
          : p.last_action
            ? { v: `Last: ${p.last_action}`, s: p.last_action_at ? `at ${istClock(p.last_action_at)} ${zone}` : undefined, small: true, sort: p.last_action }
            : { v: 'Nothing yet today', small: true },
        { raw: <Chip kind={kind}>{state}</Chip>, sort: state },
        w?.checkpoint_at
          ? { v: istClock(w.checkpoint_at), s: late ? `${ago(w.checkpoint_at, now)} past` : `in ${ago(w.checkpoint_at, now)}`, tone: late ? ('bad' as const) : undefined, sort: w.checkpoint_at }
          : { v: '—' },
        { v: `${p.finished_today} of ${planned} stages`, s: spent ? `${spanText(spent * 1000)} on orders` : undefined, sort: p.finished_today },
      ],
    }
  }

  return (
    <>
      <PageHead
        band
        title={teamTitle(desk.data?.departments ?? [])}
        sub={ready ? `${people.length} people · refreshes every minute · times in ${zone}` : desk.isError ? 'The team could not be read from the server.' : 'Loading the team from the server.'}
        figures={
          ready ? (
          <Kpis strip label="Team today">
            <Kpi title="Working" value={counts.working} />
            <Kpi title="Needs a look" value={counts.look} valueTone={counts.look ? 'warn' : undefined} />
            <Kpi title="Idle" value={counts.idle} />
            <Kpi title="Done today" value={counts.doneToday} detail="stages finished" />
          </Kpis>
          ) : undefined
        }
        tabs={
          <Tabs
            id="team"
            tabs={TEAM_VIEWS.map(([k, l]): [string, number | null] => [l, !ready || k === 'all' ? null : counts[k] || null])}
            value={labelOf(view)}
            onChange={setView}
          />
        }
      />
      <TabPanel id="team" index={TEAM_VIEWS.findIndex(([k]) => k === view)}>
      <Card>
        <DataTable
          frame={false}
          noun="people"
          mobile="cards"
          min={900}
          loading={desk.isPending}
          cols={[
            { l: 'Person', w: 190, f: 0, card: 'primary' },
            { l: 'Now', card: 'secondary' },
            { l: 'State', w: 170, f: 0, card: 'secondary' },
            { l: `Checkpoint (${zone})`, w: 150, f: 0, card: 'secondary' },
            { l: 'Today', w: 160, f: 0, card: 'hide' },
          ]}
          rows={teamView(people, view, now).map(row)}
          emptyText={
            desk.isError
              ? 'The team could not be read from the server. Reload to try again.'
              : view === 'look'
                ? 'Nobody needs a look: everyone is working inside their checkpoint or away.'
                : 'Nobody in this view right now.'
          }
        />
      </Card>
      </TabPanel>
    </>
  )
}

export default function TeamRoute() {
  const { me } = useSession()
  return mayVisit(me, 'team') ? <TeamPage /> : <RequireCap cap="assign" words="assign work or check a stage">{null}</RequireCap>
}
