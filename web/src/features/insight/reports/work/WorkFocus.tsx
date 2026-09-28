import { useStageName } from '@/domain/company/naming'
import { useGo } from '@/shared/hooks/useGo'
import { Avatar } from '@/shared/ui/Avatar'
import { Banner } from '@/shared/ui/Banner'
import { SectionHead } from '@/shared/ui/PageHead'
import { DataTable } from '@/shared/ui/DataTable'
import { FocusHead } from '@/features/insight/reports/FocusKpis'
import type { WorkTask } from '@/domain/assignment/workload'
import { useLiveWork } from '@/domain/orders/liveWork'
import { ASSIGN_STAGES } from '@/data/org'
import { AVAIL } from '@/data/people'
import { whoName, useStaff } from '@/domain/people/roster'
import { openExceptions, useOrderState } from '@/domain/orders/orders'
import { fmtHour, labelOf } from '@/shared/lib/format'
import { Inline, Note } from '@/shared/ui/Layout'

const CAUSE: Record<string, [string, string]> = {
  capacity: [
    'Everyone eligible was already at their daily target',
    'Raise the target, add someone to that department, or accept the queue.',
  ],
  unavailable: [
    'Everyone eligible was on leave or off shift',
    'Cover, or a rule that routes elsewhere when a department is empty.',
  ],
  'no-dept': ['Nobody belongs to that department', 'Add a member, or the stage cannot run at all.'],
  self: [
    'The only person free had already done the paired stage',
    'Self-review is blocked, so the work waited rather than being checked by its author.',
  ],
  coverage: [
    'Nobody covers that county or product',
    'Widen somebody’s level, or hire for the place the work keeps arriving from.',
  ],
}

type TodayTask = WorkTask

export function WorkFocus({
  focus,
  mode,
  onBack,
}: {
  focus: string
  mode: 'dept' | 'staff'
  onBack: () => void
}) {
  const { tasks: all, work } = useLiveWork()
  const navigate = useGo()
  const stageName = useStageName()
  const everyone = useStaff()
  useOrderState()
  const exc = openExceptions()

  if (focus === 'exc') {
    const causes: Record<string, typeof exc> = {}
    exc.forEach((e) => {
      ;(causes[e.why] = causes[e.why] ?? []).push(e)
    })
    return (
      <>
        <FocusHead
          title={`${exc.length} stage${exc.length === 1 ? '' : 's'} the engine could not place`}
          onBack={onBack}
        >
          These are not lost — they are waiting for a person to place them by hand. Grouped by why, because
          each cause has a different fix.
        </FocusHead>
        {Object.entries(causes)
          .sort((a, b) => b[1].length - a[1].length)
          .map(([why, list]) => {
            const c = CAUSE[why] ?? [why, '']
            return (
              <div key={why}>
                <SectionHead>
                  {c[0]} — {list.length}
                </SectionHead>
                <Banner kind="r" icon="◷" title="What would clear these">
                  {c[1]}
                </Banner>
                <DataTable
                  noun="stages"
                  min={800}
                  cols={[
                    { l: '#', w: 40, f: 0, sort: false },
                    { l: 'Order', w: 160, f: 0 },
                    { l: 'Stage', w: 140, f: 0 },
                    { l: 'Client', w: 150, f: 0 },
                    { l: 'What happened' },
                  ]}
                  rows={list.map((e, i) => ({
                    id: `${e.o.id}-${e.stage}-${i}`,
                    c: [
                      { v: i + 1, mono: true, tone: 'gr' },
                      { v: e.o.id, mono: true, s: e.o.pr },
                      { v: stageName(e.stage), small: true },
                      { v: e.o.cl, small: true },
                      { v: e.t, small: true },
                    ],
                  }))}
                  emptyText="Every stage held for this reason has been placed. Nothing here needs a person."
                />
              </div>
            )
          })}
        <Note top={10}>
          Every one of these arrived today and found no home. The Assignment screen shows the full decision
          trail for any of them.
        </Note>
      </>
    )
  }

  if (focus === 'idle') {
    const roster = everyone.filter((x) => x.dep.length)
    const busy = roster.filter((x) => (work[x.id]?.pend ?? 0) > 0)
    const idle = roster.filter((x) => !busy.includes(x))
    return (
      <>
        <FocusHead title={`${busy.length} of ${roster.length} have work in hand`} onBack={onBack}>
          {idle.length
            ? `${idle.length} finished everything assigned to them, or were never given any. Those are two different situations and the list separates them.`
            : 'Nobody is sitting without work.'}
        </FocusHead>

        <SectionHead>Nothing on their desk — {idle.length}</SectionHead>
        <DataTable
          noun="people"
          min={720}
          cols={[{ l: 'Person', w: 200, f: 0 }, { l: 'Departments', w: 190, f: 0 }, { l: 'Today', w: 130, f: 0 }, { l: 'Why' }]}
          rows={idle.map((x) => {
            const wk = work[x.id] ?? { done: 0, tot: 0 }
            return {
              id: x.id,
              c: [
                {
                  raw: (
                    <Inline gap={8}>
                      <Avatar
                        name={x.n}
                        title={`Open ${x.n}`}
                        onClick={() => navigate({ to: '/staff/$personId', params: { personId: x.id } })}
                      />
                      <div className="v">{x.n}</div>
                    </Inline>
                  ),
                  sort: x.n,
                },
                { v: x.dep.map(stageName).join(', '), small: true, tone: 'gr' },
                { v: wk.tot || 0, mono: true, s: `${wk.done || 0} done` },
                x.avail !== 'ok'
                  ? { v: `${labelOf(AVAIL, x.avail)[0]} — not eligible today`, small: true, tone: 'warn' }
                  : wk.tot
                    ? { v: `finished all ${wk.tot} of theirs`, small: true, tone: 'ok' }
                    : { v: 'never given anything — capacity going unused', small: true, tone: 'bad' },
              ],
            }
          })}
          emptyText="Everyone has something in hand. Anyone who clears their queue or is never given work shows up here."
        />

        <SectionHead>Working now — {busy.length}</SectionHead>
        <DataTable
          noun="people"
          min={680}
          cols={[{ l: 'Person', w: 200, f: 0 }, { l: 'Departments', w: 190, f: 0 }, { l: 'In hand', w: 110, f: 0 }, { l: 'Progress' }]}
          rows={busy
            .flatMap((x) => {
              const wk = work[x.id]
              return wk ? [{ x, wk }] : []
            })
            .sort((a, b) => b.wk.pend - a.wk.pend)
            .map(({ x, wk }) => ({
              id: x.id,
              c: [
                {
                  raw: (
                    <Inline gap={8}>
                      <Avatar name={x.n} />
                      <div className="v">{x.n}</div>
                    </Inline>
                  ),
                  sort: x.n,
                },
                { v: x.dep.map(stageName).join(', '), small: true, tone: 'gr' },
                { v: wk.pend, mono: true, tone: 'warn' },
                {
                  raw: (
                    <>
                      <div className="split mt-1.25">
                        <span className="bg-ok" style={{ width: `${wk.pct}%` }} />
                        <span className="bg-warn" style={{ width: `${100 - wk.pct}%` }} />
                      </div>
                      <div className="s">
                        {wk.pct}% of {wk.tot} complete
                      </div>
                    </>
                  ),
                  sort: wk.pct,
                },
              ],
            }))}
          emptyText="Nobody is holding unfinished work right now. New orders are assigned as they arrive."
        />
        <Note top={10}>
          "Nobody idle" counts people holding unfinished work. Somebody who cleared their queue is not idle in
          any way worth worrying about — somebody who was never given any is.
        </Note>
      </>
    )
  }

  const list = (focus === 'done' ? all.filter((a) => a.fin) : focus === 'pend' ? all.filter((a) => !a.fin) : all)
    .slice()
    .sort((a, b) => a.hr - b.hr)
  const groups = mode === 'dept' ? ASSIGN_STAGES : [...new Set(list.map((a) => a.who))]

  return (
    <>
      <FocusHead
        title={
          focus === 'done'
            ? `The ${list.length} stages finished today`
            : focus === 'pend'
              ? `The ${list.length} stages still open`
              : `All ${list.length} stage tasks today`
        }
        onBack={onBack}
      >
        One order passes through every department, so a single order appears once per stage. Grouped by{' '}
        {mode === 'dept' ? 'department' : 'person'}.
      </FocusHead>
      {groups.map((g) => {
        const mine = list.filter((a) => (mode === 'dept' ? a.stage === g : a.who === g))
        return mine.length ? <TaskGroup key={g} group={g} mode={mode} tasks={mine} /> : null
      })}
      <Note top={10}>
        Ordered by arrival time, because that is the order the engine placed them in.
      </Note>
    </>
  )
}


function TaskGroup({ group, mode, tasks }: { group: string; mode: 'dept' | 'staff'; tasks: TodayTask[] }) {
  const stageName = useStageName()
  return (
    <div>
      <SectionHead>
        {mode === 'dept' ? stageName(group) : whoName(group)} — {tasks.length}
      </SectionHead>
      <DataTable
        noun="stage tasks"
        min={840}
        cols={[
          { l: '#', w: 40, f: 0, sort: false },
          { l: 'Arrived', w: 105, f: 0 },
          { l: 'Order', w: 150, f: 0 },
          { l: 'Client', w: 140, f: 0 },
          { l: mode === 'dept' ? 'Who has it' : 'Stage', w: 160, f: 0 },
          { l: 'Status' },
        ]}
        rows={tasks.map((a, i) => ({
          id: `${a.o.id}-${a.stage}-${i}`,
          c: [
            { v: i + 1, mono: true, tone: 'gr' },
            { v: fmtHour(a.hr), mono: true, sort: a.hr },
            { v: a.o.id, mono: true, s: a.o.pr },
            { v: a.o.cl, small: true },
            { v: mode === 'dept' ? whoName(a.who) : stageName(a.stage), small: true },
            a.fin ? { v: 'Completed', chip: 'v' } : { v: 'On their desk', chip: 'r' },
          ],
        }))}
        emptyText="Nothing in this group today. Go back to the report to pick another view."
      />
    </div>
  )
}
