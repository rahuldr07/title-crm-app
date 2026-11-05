import { useStageName } from '@/domain/company/naming'
import { useGo } from '@/shared/hooks/useGo'
import { useSession } from '@/domain/auth/SessionProvider'
import { routeNeeds } from '@/domain/auth/permissions'
import { BarRow } from '@/shared/ui/Bar'
import { Btn } from '@/shared/ui/Button'
import { Card, CardHead, Label } from '@/shared/ui/Card'
import { DataTable } from '@/shared/ui/DataTable'
import { Chip } from '@/shared/ui/Chip'
import { AVAIL } from '@/data/people'
import { availOn } from '@/domain/leave/leave'
import { now } from '@/shared/lib/clock'
import { fmtHour, fmtHour12, labelOf, TZ } from '@/shared/lib/format'
import type { Person } from '@/data/types'
import { CAPACITY_AMBER, CAPACITY_RED, capacityTone, loadTone } from '@/domain/orders/metrics'
import type { AssignmentBoard } from '@/domain/assignment/engine'
import { loadOf, useDayLoads } from '@/domain/orders/dayLoad'
import { Inline, Note } from '@/shared/ui/Layout'
import { Banner } from '@/shared/ui/Banner'

export function CapacityTab({ board }: { board: AssignmentBoard }) {
  const navigate = useGo()
  const { can } = useSession()
  const stageName = useStageName()
  const companyNeeds = routeNeeds('company')
  const mayEditStaff = !companyNeeds || can(companyNeeds)
  const { run } = board
  const loads = useDayLoads(run.ctx.staff)
  const plan = run.assigns.filter((a) => a.today)

  const today = now()
  const availOf = (s: Person) => availOn(s, today)
  const rostered = run.ctx.staff.filter((s) => s.dep.length)
  const available = rostered.filter((s) => availOf(s) === 'ok')
  const totalCap = available.reduce((a, s) => a + s.cap, 0)

  const room = (s: Person) => s.cap - loadOf(loads, s.id)
  const groups = [...new Set(rostered.map((s) => s.dep[0] ?? ''))].map(
    (dep): [string, Person[]] => [dep, rostered.filter((s) => (s.dep[0] ?? '') === dep).sort((a, b) => room(a) - room(b))],
  )
  const atTarget = available.filter((s) => loadOf(loads, s.id) >= s.cap)
  const stagesAffected = [...new Set(atTarget.flatMap((s) => s.dep))]

  return (
    <>
      {atTarget.length ? (
        <Banner tone="warning" title={<>{atTarget.length} {atTarget.length === 1 ? 'person is' : 'people are'} at their target
              with orders still arriving</>}>{atTarget.map((s) => s.n).join(', ')}. Anything else needing{' '}
            {stagesAffected.map(stageName).join(' or ')} today becomes an exception.
            <div className="mt-1 text-13">
              Raising a target or bringing someone in clears it prospectively — it does not re-place
              what already failed.
            </div></Banner>
      ) : null}

      <Card padded>
        <Label>Load through the day, by hour {TZ}</Label>
        <Inline gap={5} align="flex-end" className="h-37.5 mt-1.5">
          {run.hourly.map((h) => {
            const used = Object.values(h.load).reduce((a, b) => a + b, 0)
            const pct = totalCap ? Math.round((used / totalCap) * 100) : 0
            return (
              <div
                key={h.hr}
                className="flex-1 flex flex-col justify-end h-full gap-1"
                title={pct > 100 ? `${fmtHour(h.hr)} — past total capacity; what did not fit waits as exceptions` : `${fmtHour(h.hr)} — ${pct}% of total capacity used`}
              >
                <span className="font-mono tabular-nums tf-muted text-xs text-center">
                  {pct > 100 ? '100%+' : `${pct}%`}
                </span>
                <span
                  style={{
                    background: capacityTone(pct).fill,
                    borderRadius: 'var(--radius-sm) var(--radius-sm) 0 0',
                    height: `${Math.min(100, pct)}%`,
                  }}
                />
                <span className="font-mono tabular-nums text-xs text-center whitespace-nowrap">
                  {fmtHour12(h.hr).replace(':00', '')}
                </span>
              </div>
            )
          })}
        </Inline>
        <Note top={12}>
          Total capacity consumed as the day fills. Amber from {CAPACITY_AMBER}%, red only past {CAPACITY_RED}%, the point at which
          the next arrival becomes an exception. People below follow the same rule against their own target.
        </Note>
      </Card>

      <Card padded top={18}>
        <Label>Per person: today’s load (carried in + placed today) against target</Label>
        {groups.map(([dep, people]) => (
          <div key={dep} className="mt-3">
            <h3 className="m-0 mb-1 text-13 font-semibold">
              {stageName(dep)} · {people.length} {people.length === 1 ? 'person' : 'people'}
            </h3>
            {people.map((s) => {
              const added = plan.filter((p) => p.who === s.id).length
              const total = loadOf(loads, s.id)
              const before = total - added
              const tone = loadTone(total, s.cap)
              return (
                <BarRow
                  key={s.id}
                  cols="150px 1fr 120px"
                  padding="7px 0"
                  labelClass=""
                  label={
                    <>
                      {s.n}
                      {availOf(s) !== 'ok' ? (
                        <>
                          {' '}
                          <Chip kind={labelOf(AVAIL, availOf(s))[1]}>{labelOf(AVAIL, availOf(s))[0]}</Chip>
                        </>
                      ) : null}
                    </>
                  }
                  value={total}
                  max={s.cap}
                  tone={tone}
                  split={{ carried: before, added }}
                  title={`${before} already open, ${added} added, target ${s.cap}`}
                  rightClass={`font-mono tabular-nums text-13 ${tone === 'bad' ? 'text-destructive-strong' : tone === 'warn' ? 'text-warning-strong' : ''}`}
                  right={
                    <>
                      {total} / {s.cap}
                      {added ? <span> +{added}</span> : null}
                    </>
                  }
                />
              )
            })}
          </div>
        ))}
        <Note size="label" top={10}>
          Grouped by department, least room left first. The first segment is the work they carried in and the second, “+N”, is what
          today’s automatic placement added. Amber from 90% of the target, red only past it.
        </Note>
      </Card>

      <Card top={18}>
        <CardHead
          title="Availability today"
          actions={
            mayEditStaff ? (
              <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/company', search: { tab: 'Staff' } })}>
                Edit staff
              </Btn>
            ) : null
          }
        />
        <DataTable
          frame={false}
          noun="staff"
          paged={false}
          min={640}
          cols={[
            { l: 'Staff', w: 170 },
            { l: 'Departments' },
            { l: 'Target', w: 80, f: 0 },
            { l: 'Load today', w: 100, f: 0 },
            { l: 'Room left', w: 90, f: 0 },
            { l: 'Status', w: 130, f: 0 },
          ]}
          rows={rostered.map((s) => {
            const total = loadOf(loads, s.id)
            const [status, kind] = labelOf(AVAIL, availOf(s))
            return {
              id: s.id,
              c: [
                { v: <b>{s.n}</b>, sort: s.n },
                { v: s.dep.map(stageName).join(', ') },
                { v: s.cap, mono: true },
                { v: total, mono: true },
                { v: Math.max(0, s.cap - total), mono: true, sort: s.cap - total, ...(loadTone(total, s.cap) ? { tone: loadTone(total, s.cap) } : {}) },
                { v: status, chip: kind },
              ],
            }
          })}
          emptyText="Nobody is on the assignment roster yet."
        />
      </Card>
    </>
  )
}
