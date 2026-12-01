import { useMemo } from 'react'
import { useServerCapacity } from '@/domain/assignment/useAssignmentServer'
import { useSession } from '@/domain/auth/SessionProvider'
import { STAFF_CAPABILITY } from '@/domain/auth/permissions'
import { useDayLoads } from '@/domain/orders/dayLoad'
import { useStaff } from '@/domain/people/roster'
import { useGo } from '@/shared/hooks/useGo'
import { now } from '@/shared/lib/clock'
import { Anchor } from '@/shared/ui/Anchor'
import { Empty } from '@/shared/ui/Banner'
import { BarList, Legend, type BarSeg } from '@/shared/ui/BarCharts'
import { Card, Label } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { deptLoad, deptRoom, loadText, personRoom, seedLoad, serverLoad, type LoadRow } from '@/domain/assignment/loadRows'

function loadSegs(r: LoadRow): BarSeg[] {
  if (r.target <= 0) return []
  const carried = Math.min(100, (r.carried / r.target) * 100)
  return [
    { tone: 'carry', value: carried },
    { tone: 'accent', value: Math.min(100 - carried, (r.given / r.target) * 100) },
  ]
}

function Load({ rows }: { rows: readonly LoadRow[] }) {
  const { can } = useSession()
  const navigate = useGo()
  const opens = can(STAFF_CAPABILITY) || can('assign')
  const depts = deptLoad(rows)
  if (!rows.length) {
    return (
      <Card>
        <Empty>Nobody is on the assignment roster yet.</Empty>
      </Card>
    )
  }
  return (
    <>
      <Kpis label="Department load" compact plain style={{ gridTemplateColumns: `repeat(${Math.min(depts.length, 6)}, minmax(0, 1fr))` }}>
        {depts.map((d) => (
          <Kpi
            key={d.dept}
            title={d.dept}
            value={<span className="whitespace-nowrap">{loadText(d.load, d.target)}</span>}
            valueSize="var(--text-lg)"
            detail={`${deptRoom(d)} · ${d.inn} of ${d.all} in`}
          />
        ))}
      </Kpis>
      <div className="mt-(--stack)">
        <Legend
          items={[
            ...(rows.some((r) => r.carried) ? [{ name: 'Carried in from yesterday', tone: 'carry' as const }] : []),
            { name: 'Given out today', tone: 'accent' },
          ]}
        />
        <Note top={4}>The full bar is the person’s daily target.</Note>
      </div>
      {depts.map((d) => {
        const mine = rows.filter((r) => r.dept === d.dept)
        const away = mine.filter((r) => r.away)
        return (
          <Card key={d.dept} padded top={16}>
            <Label>{d.dept}</Label>
            {d.inn ? (
            <BarList
              label={`${d.dept}, load against target`}
              max={100}
              rows={mine
                .filter((r) => !r.away)
                .map((r) => ({
                  id: r.id,
                  label: opens ? (
                    <Anchor
                      href={`/people/${r.id}`}
                      className="inline-flex min-h-11 items-center text-primary underline"
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey) return
                        e.preventDefault()
                        navigate({ to: '/people/$personId', params: { personId: r.id } })
                      }}
                    >
                      {r.name}
                    </Anchor>
                  ) : (
                    r.name
                  ),
                  segs: loadSegs(r),
                  value: loadText(r.load, r.target),
                  valueSub: personRoom(r),
                }))}
            />
            ) : null}
            {away.length ? <Note top={12}>Not in: {away.map((r) => `${r.name} (${(r.away ?? '').toLowerCase()})`).join(', ')}</Note> : null}
          </Card>
        )
      })}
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
