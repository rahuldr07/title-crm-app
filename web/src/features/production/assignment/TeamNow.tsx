import { useContext, useEffect, useMemo, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useSession } from '@/domain/auth/SessionProvider'
import { STAFF_CAPABILITY } from '@/domain/auth/permissions'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { useDepartments } from '@/domain/company/departments'
import { useDayLoads } from '@/domain/orders/dayLoad'
import { mayOpenOrder, orderAsEdited, orderById } from '@/domain/orders/orders'
import { useDesk } from '@/domain/orders/useDesk'
import { useStaff } from '@/domain/people/roster'
import { useGo } from '@/shared/hooks/useGo'
import { now, wallNow } from '@/shared/lib/clock'
import { TZ } from '@/shared/lib/format'
import { zoneLabel } from '@/shared/lib/ist'
import { Empty } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Combobox } from '@/shared/ui/Combobox'
import { useVariant } from '@/shared/lib/appearance'
import { Select } from '@/shared/ui/Controls'
import { inBar } from '@/shared/ui/style'
import { DataTable } from '@/shared/ui/DataTable'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { inTeamView, TeamExport, teamCsv } from './teamExport'
import { deskCounts, deskFor, seedDesk, serverDesk, teamState, teamViews, VIEW_NOTES, viewOf, type DeskRow } from './team'

function Desk({ rows, zone, mayOpen, loading, failed }: { rows: readonly DeskRow[]; zone: string; mayOpen: (number: string) => boolean; loading?: boolean; failed?: boolean }) {
  const { can } = useSession()
  const { view: param } = useSearch({ from: '/team' })
  const navigate = useGo()
  const reference = useVariant() === 'reference'
  const [dept, setDept] = useState('')
  const view = viewOf(param)
  const lead = can('assign')
  const opens = can(STAFF_CAPABILITY) || lead
  const shown = dept ? rows.filter((r) => r.dept.split(', ').includes(dept)) : rows
  const counts = deskCounts(shown)
  const depts = [...new Set(rows.flatMap((r) => (r.dept ? r.dept.split(', ') : [])))]
  const { run: exportRef, ready } = useContext(TeamExport)
  const usable = !loading && !failed && shown.length > 0
  useEffect(() => {
    exportRef.current = () => downloadCSV(csvName('team'), teamCsv(shown.filter((r) => inTeamView(r, view)), zone))
    ready(usable)
    return () => {
      exportRef.current = null
      ready(false)
    }
  }, [exportRef, ready, usable, shown, view, zone])

  return (
    <>
      <div>
        <DataTable fill
          noun="people"
         
          mobile="cards"
          min={reference ? 760 : 880}
          loading={!!loading}
          pills={teamViews(reference).map(([key, label]) => ({ key, label, count: counts[key], ...(reference ? { detail: VIEW_NOTES[key], ...(key === 'look' && counts[key] ? { meaning: 'warn' as const } : key === 'working' && counts[key] ? { meaning: 'ok' as const } : {}) } : {}) }))}
          {...(reference ? { tiles: true, reset: 'Reset filters' } : {})}
          activePill={view}
          onPill={(next) => navigate({ to: '/team', search: next === 'all' ? {} : { view: next }, replace: true })}
          search="Search people"
          facets={
            lead && depts.length > 1 ? (
              reference ? (
                <Select label="Filter by department" className={inBar} options={[['', 'All departments'] as const, ...depts.map((d) => [d, d] as const)]} value={dept} onChange={setDept} />
              ) : (
                <Combobox facet label="Department" options={depts.map((d) => ({ v: d, label: d }))} value={dept} onChange={setDept} />
              )
            ) : undefined
          }
          parts={dept ? [`in ${dept}`] : []}
          onClear={dept ? () => setDept('') : undefined}
          cols={
            reference
              ? [
                  { l: 'Person', w: 155, f: 0, card: 'primary' },
                  { l: 'Work status', w: 155, f: 0, card: 'secondary' },
                  { l: 'Current or next order', card: 'secondary' },
                  { l: `Due (${zone})`, w: 145, f: 0, sort: false, card: 'secondary' },
                  { l: 'Today’s tasks', w: 140, f: 0, card: 'secondary' },
                ]
              : [
                  { l: 'Person', w: 200, f: 0, card: 'primary' },
                  { l: 'State', w: 190, f: 0, card: 'secondary' },
                  { l: 'On order', card: 'secondary' },
                  { l: `Checkpoint (${zone})`, w: 190, f: 0, sort: false, card: 'secondary' },
                  { l: 'Today', w: 150, f: 0, card: 'secondary' },
                ]
          }
          rows={shown.map((r) => {
            const person = opens ? r.personId : undefined
            const order = r.on && mayOpen(r.on.number) ? r.on.number : undefined
            const open = person
              ? () => navigate({ to: '/people/$personId', params: { personId: person } })
              : order
                ? () => navigate({ to: '/orders/$orderId', params: { orderId: order } })
                : undefined
            return {
              id: r.id,
              k: [...(r.look ? ['look'] : []), ...(r.working ? ['working'] : []), ...(r.away ? ['away'] : [])],
              search: [r.name, r.on?.number ?? '', r.on?.sub ?? ''].join(' '),
              ...(open ? { onClick: open, label: person ? `Open ${r.name}` : `Open order ${order ?? ''}, ${r.name}` } : {}),
              c: [
                reference ? { v: r.name, s: r.dept, who: r.name } : { v: r.name, s: r.dept },
                { raw: <Chip kind={r.state[1]}>{r.state[0]}</Chip>, sort: r.state[0] },
                r.on ? { v: r.on.line, s: r.on.sub, sort: r.on.number } : { v: r.away ? '' : (r.idle ?? '—') },
                r.checkpoint ? { v: r.checkpoint.at, s: r.checkpoint.rel, tone: r.checkpoint.late ? ('bad' as const) : undefined } : { v: r.away ? '' : '—' },
                r.today && !reference
                  ? { v: `${r.today.todo} to do`, s: `${r.today.done} done${r.today.carried ? ` · ${r.today.carried} carried in` : ''}${r.today.behind ? ` · ${r.today.behind} behind` : ''}`, sort: r.today.todo }
                  : r.today
                  ? { raw: <span className="block whitespace-normal">{r.today.todo} pending<span className="block text-13 text-ink2">{`${r.today.done} completed${r.today.carried ? ` · ${r.today.carried} pending from previous days` : ''}${r.today.behind ? ` · ${r.today.behind} behind` : ''}`}</span></span>, sort: r.today.todo }
                  : { v: '' },
              ],
            }
          })}
          emptyText={failed ? 'The team could not be read from the server. Reload to try again.' : 'Nobody matches this view right now.'}
        />
      </div>
    </>
  )
}

function Nobody({ children }: { children: string }) {
  return (
    <Card>
      <Empty icon="◎">{children}</Empty>
    </Card>
  )
}

function ServerNow() {
  const { account } = useSession()
  const desk = useDesk()
  const at = wallNow()
  const everyone = desk.data?.people ?? []
  const people = everyone.filter((p) => p.account_id !== account?.account_id)
  const me = everyone.find((p) => p.account_id === account?.account_id)
  if (desk.isSuccess && people.length === 0) {
    return (
      <Nobody>
        {me
          ? `Team lists the people whose work you check, and you check nobody’s. You are ${teamState(me, at)[0].toLowerCase()}${me.working ? ` on ${me.working.number}` : ''}.`
          : 'Team lists the people whose work you check. It reads from the server, and there is nobody to follow here.'}
      </Nobody>
    )
  }
  const names = new Map((desk.data?.departments ?? []).map((d) => [d.id, d.name]))
  return (
    <Desk
      rows={serverDesk(people, names, at)}
      zone={zoneLabel()}
      mayOpen={() => true}
      loading={desk.isPending}
      failed={desk.isError}
    />
  )
}

function SeedNow() {
  const { me } = useSession()
  const staff = useStaff()
  const depts = useDepartments()
  const people = useMemo(() => deskFor(me, staff, depts), [me, staff, depts])
  const loads = useDayLoads(people)
  const { markOf } = useTimeclock()
  const rows = useMemo(() => seedDesk(people, loads, now(), markOf), [people, loads, markOf])
  if (!people.length) return <Nobody>Team lists the people whose work you check, and you check nobody’s.</Nobody>
  const mayOpen = (number: string) => {
    const order = orderById(number)
    return !!order && mayOpenOrder(me, orderAsEdited(order))
  }
  return <Desk rows={rows} zone={TZ} mayOpen={mayOpen} />
}

export function TeamNow() {
  return useSession().authority === 'server' ? <ServerNow /> : <SeedNow />
}
