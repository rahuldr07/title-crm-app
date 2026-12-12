import { useMemo, useState } from 'react'
import { useServerCapacity } from '@/domain/assignment/useAssignmentServer'
import { useSession } from '@/domain/auth/SessionProvider'
import { STAFF_CAPABILITY } from '@/domain/auth/permissions'
import { useDayLoads } from '@/domain/orders/dayLoad'
import { useStaff } from '@/domain/people/roster'
import { useGo } from '@/shared/hooks/useGo'
import { now } from '@/shared/lib/clock'
import { Empty } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { DataTable } from '@/shared/ui/DataTable'
import { Select } from '@/shared/ui/Controls'
import { inBar } from '@/shared/ui/style'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { deptLoad, deptRoom, loadText, personRoom, seedLoad, serverLoad, type LoadRow } from '@/domain/assignment/loadRows'

function Load({ rows }: { rows: readonly LoadRow[] }) {
  const { can } = useSession()
  const navigate = useGo()
  const [dept, setDept] = useState('')
  const opens = can(STAFF_CAPABILITY) || can('assign')
  const depts = [...new Set(rows.map((r) => r.dept))]
  if (!rows.length) {
    return (
      <Card>
        <Empty>Nobody is on the assignment roster yet.</Empty>
      </Card>
    )
  }
  return (
    <>
    <Kpis label="Department load">
      {deptLoad(rows.filter((r) => !dept || r.dept === dept)).map((d) => (
        <Kpi key={d.dept} title={d.dept} value={loadText(d.load, d.target)} detail={`${deptRoom(d)} · ${d.inn} of ${d.all} in`} />
      ))}
    </Kpis>
    <div className="mt-(--stack)">
    <DataTable
      noun="people"
      paged={false}
      mobile="cards"
      min={720}
      search="Search people"
      facets={depts.length > 1 ? <Select label="Filter by department" className={inBar} options={[['', 'All departments'] as const, ...depts.map((d) => [d, d] as const)]} value={dept} onChange={setDept} /> : undefined}
      parts={dept ? [`in ${dept}`] : []}
      onClear={dept ? () => setDept('') : undefined}
      reset="Reset filters"
      cols={[
        { l: 'Person', w: 190, f: 0, card: 'primary' },
        { l: 'Department', w: 130, f: 0, card: 'secondary' },
        { l: 'Completed', w: 110, f: 0, num: true, card: 'secondary' },
        { l: 'Pending', w: 100, f: 0, num: true, card: 'secondary' },
        { l: 'Pending from previous days', w: 190, f: 0 },
        { l: 'Load', card: 'secondary' },
      ]}
      rows={rows
        .filter((r) => !dept || r.dept === dept)
        .map((r) => ({
          id: r.id,
          search: `${r.name} ${r.dept}`,
          ...(opens ? { onClick: () => navigate({ to: '/people/$personId', params: { personId: r.id } }), label: `Open ${r.name}` } : {}),
          c: [
            { v: r.name, who: r.name, ...(r.away ? { s: r.away } : {}) },
            { v: r.dept },
            { v: r.away ? '—' : r.done, mono: true, sort: r.done },
            { v: r.away ? '—' : Math.max(0, r.load - r.done), mono: true, sort: r.load - r.done },
            { raw: <span className="block text-center font-mono tabular-nums">{r.carried || '—'}</span>, sort: r.carried },
            { v: r.away ? 'Not in today' : loadText(r.load, r.target), s: r.away ? undefined : `${personRoom(r)} · ${r.given} given today` },
          ],
        }))}
      emptyText="Nobody matches these filters. Reset them to see everyone."
    />
    </div>
    </>
  )
}

function SeedLoad() {
  const staff = useStaff()
  const loads = useDayLoads(staff)
  const rows = useMemo(() => seedLoad(staff.filter((p) => p.dep.length > 0 && p.active !== false), loads, now()), [staff, loads])
  return <Load rows={rows} />
}

function ServerLoad() {
  const capacity = useServerCapacity()
  if (capacity.isPending) return <Note>Loading workloads.</Note>
  if (capacity.isError || !capacity.data) {
    return (
      <Card>
        <Empty icon="⚑">The workloads could not be read. Reload to try again.</Empty>
      </Card>
    )
  }
  return <Load rows={serverLoad(capacity.data)} />
}

export function TeamLoad() {
  return useSession().authority === 'server' ? <ServerLoad /> : <SeedLoad />
}
