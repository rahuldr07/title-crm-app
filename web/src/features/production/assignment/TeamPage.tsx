import { useSearch } from '@tanstack/react-router'
import { useSession } from '@/domain/auth/SessionProvider'
import { deskWords, needsALook, overCheckpoint, teamCounts, teamView, timeSummary } from '@/domain/orders/desk'
import type { DeskPerson } from '@/domain/orders/desk.api'
import { stageLabel } from '@/domain/orders/orders.map'
import { useDesk, useTimeWorked } from '@/domain/orders/useDesk'
import { useGo } from '@/shared/hooks/useGo'
import { wallNow } from '@/shared/lib/clock'
import { spanText } from '@/shared/lib/format'
import { istClock, istDay } from '@/shared/lib/ist'
import { Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { DataTable } from '@/shared/ui/DataTable'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead } from '@/shared/ui/PageHead'
import { Tabs } from '@/shared/ui/Tabs'
import { personCell } from '@/shared/ui/WorkDesk'
import { labelOf, TEAM_VIEWS, teamState, teamTitle, viewOf } from './team'

const ago = (at: string, now: Date) => spanText(Math.abs(now.getTime() - new Date(at).getTime()))

export default function TeamPage() {
  const { account, authState } = useSession()
  const desk = useDesk()
  const time = useTimeWorked({ since: istDay(wallNow()) })
  const { view: param } = useSearch({ from: '/team' })
  const navigate = useGo()
  const now = wallNow()
  const view = viewOf(labelOf(param))
  const everyone = desk.data?.people ?? []
  const people = everyone.filter((p) => p.account_id !== account?.account_id)
  const me = everyone.find((p) => p.account_id === account?.account_id)
  const names = new Map((desk.data?.departments ?? []).map((d) => [d.id, d.name]))
  const counts = teamCounts(people, now)
  const open = (number: string) => navigate({ to: '/orders/$orderId', params: { orderId: number } })
  const setView = (label: string) => navigate({ to: '/team', search: viewOf(label) === 'look' ? {} : { view: viewOf(label) }, replace: true })

  if (authState !== 'authenticated' || (desk.isSuccess && people.length === 0)) {
    return (
      <>
        <PageHead band title="Team" />
        <Card>
          <Empty icon="◎">
            {me
              ? `Team lists the people whose work you check, and you check nobody’s. You are ${deskWords(me.state).toLowerCase()}${me.working ? ` on ${me.working.number}` : ''}.`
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
            ? { v: `Last: ${p.last_action}`, s: p.last_action_at ? `at ${istClock(p.last_action_at)}` : undefined, small: true, sort: p.last_action }
            : { v: 'Nothing yet today', small: true },
        { raw: <Chip kind={kind}>{state}</Chip>, sort: state },
        w?.checkpoint_at
          ? { v: istClock(w.checkpoint_at), s: late ? `${ago(w.checkpoint_at, now)} past` : `in ${ago(w.checkpoint_at, now)}`, tone: late ? ('bad' as const) : undefined, sort: w.checkpoint_at }
          : { v: '—' },
        { v: `${p.finished_today} of ${planned} stages`, s: spent ? `${spanText(spent * 1000)} on orders` : undefined, sort: p.finished_today },
        w
          ? {
              raw: (
                <Btn size="sm" variant="ghost" aria-label={`Open order ${w.number}`} onClick={() => open(w.number)}>
                  Open
                </Btn>
              ),
            }
          : { v: '' },
      ],
    }
  }

  return (
    <>
      <PageHead
        band
        title={teamTitle(desk.data?.departments ?? [])}
        sub={`${people.length} people · refreshes every minute · times in IST`}
        figures={
          <Kpis strip label="Team today">
            <Kpi title="Working" value={counts.working} />
            <Kpi title="Needs a look" value={counts.look} valueTone={counts.look ? 'warn' : undefined} />
            <Kpi title="Idle" value={counts.idle} />
            <Kpi title="Done today" value={counts.doneToday} detail="stages finished" />
          </Kpis>
        }
        tabs={
          <Tabs
            id="team"
            tabs={TEAM_VIEWS.map(([k, l]): [string, number | null] => [l, k === 'all' ? null : k === 'look' ? counts.look || null : counts[k] || null])}
            value={labelOf(view)}
            onChange={setView}
          />
        }
      />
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
            { l: 'Checkpoint (IST)', w: 150, f: 0, card: 'secondary' },
            { l: 'Today', w: 160, f: 0, card: 'hide' },
            { l: '', w: 88, f: 0, sort: false, pin: 'end' },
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
    </>
  )
}
