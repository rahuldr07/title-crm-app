import { useState } from 'react'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { DataTable } from '@/shared/ui/DataTable'
import { useVariant } from '@/shared/lib/appearance'
import { Note } from '@/shared/ui/Layout'
import type { Member, Task, Totals } from './monitor'
import type { ChartRow } from './MonitorCharts'
import { ROW_BTN, Tile, Track } from './MonitorLook'
import { clockText, hoursText, urgent } from './monitorViews'

interface Insight {
  label: string
  tone?: 'bad' | 'warn'
  value: string
  text: string
  act?: [string, () => void]
}

function InsightCard({ x }: { x: Insight }) {
  return (
    <div className="min-w-0 rounded-card border border-border bg-card p-4">
      <span className="flex items-center gap-2 text-13 font-semibold text-ink2">
        <Tile small tone={x.tone ?? 'good'} name={x.tone === 'bad' ? 'late' : x.tone === 'warn' ? 'risk' : 'check'} />
        {x.label}
      </span>
      <strong className="mt-2 block text-lg">{x.value}</strong>
      <Note top={4}>{x.text}</Note>
      {x.act ? (
        <LinkButton className="mt-2 font-semibold" onClick={x.act[1]}>{`${x.act[0]} ›`}</LinkButton>
      ) : null}
    </div>
  )
}

export interface InsightInput {
  depts: readonly ChartRow[] | null
  members: readonly Member[]
  tasks: readonly Task[]
  t: Totals
  deptOf: (id: string) => string
  pickDept: (d: string) => void
  pickPerson: (id: string) => void
  openOrder: (n: string) => void
  showHeld: () => void
}

export function Insights({ depts, members, tasks, t, deptOf, pickDept, pickPerson, openOrder, showHeld }: InsightInput) {
  const worstDept = depts?.[0]
  const worst = members[0]
  const first = urgent(tasks)[0]
  const held = tasks.filter((k) => k.cause !== 'queue').length
  const busy = t.late + t.risk > 0
  const cards: Insight[] = [
    worstDept
      ? busy && worstDept.t.late + worstDept.t.risk
        ? { label: 'Department to prioritise', tone: 'bad', value: worstDept.name, text: `${worstDept.t.late} overdue and ${worstDept.t.risk} due soon. Review its queue and who has room.`, act: ['Review department', () => pickDept(worstDept.key)] }
        : { label: 'Department to prioritise', value: 'All departments on track', text: 'No checkpoint is overdue or due soon in this view.' }
      : { label: 'Priority workload', ...(busy ? { tone: 'warn' as const } : {}), value: `${t.late + t.risk} urgent tasks`, text: busy ? 'Clear the overdue and due-soon stages before giving out more work.' : 'No urgent checkpoint is left in this department.' },
    worst && worst.late + worst.risk
      ? { label: 'Staff queue to review', tone: 'warn', value: worst.name, text: `${deptOf(worst.id)} · ${worst.late} overdue and ${worst.risk} due soon. Check their orders for blockers.`, act: ['Inspect their queue', () => pickPerson(worst.id)] }
      : { label: 'Staff queue to review', value: 'No urgent queues', text: 'Every person’s checkpoints are on track.' },
    first
      ? { label: 'Oldest urgent task', tone: 'warn', value: first.order, text: `${first.late ? 'Overdue' : 'Due soon'} · ${first.stage} · ${first.owner}`, act: ['Open order', () => openOrder(first.order)] }
      : { label: 'Oldest urgent task', value: 'No urgent tasks', text: 'Every listed checkpoint is more than a few hours away.' },
    {
      label: 'Held up by something else',
      ...(held ? { tone: 'warn' as const } : {}),
      value: `${held} held up`,
      text: held ? 'Waiting statuses, missing documents or an earlier stage not yet finished. Clear these; they are not the holder’s doing.' : 'Nothing in this view waits on another stage or a status.',
      ...(held ? { act: ['View held-up stages', showHeld] as [string, () => void] } : {}),
    },
  ]
  return (
    <section aria-labelledby="wm-insights">
      <h2 id="wm-insights" className="tf-heading tf-heading--sec">Operational insights</h2>
      <Note bottom={12}>What is behind, why it is behind, and what to do next.</Note>
      <div className="grid gap-3 @min-[36rem]:grid-cols-2 @min-[64rem]:grid-cols-4">
        {cards.map((x) => (
          <InsightCard key={x.label} x={x} />
        ))}
      </div>
    </section>
  )
}

const Progress = ({ pct }: { pct: number }) => (
  <div className="w-24">
    <span className="font-mono tabular-nums">{pct}%</span>
    <Track pct={pct} />
  </div>
)

const lateRisk = (late: number, risk: number) => (
  <span>
    <span className={late ? 'text-danger-text' : undefined}>{late} late</span> · <span className={risk ? 'text-warning-text' : undefined}>{risk} at risk</span>
  </span>
)

export function DeptTable({ rows, onPick, onNotify }: { rows: readonly ChartRow[]; onPick: (d: string) => void; onNotify: (d: string) => void }) {
  const btn = useRowBtns()
  return (
    <DataTable
      noun="departments"
      paged={false}
      mobile="cards"
      min={760}
      cols={[
        { l: 'Department', w: 150, f: 0, card: 'primary' },
        { l: 'Assigned', w: 100, f: 0, num: true, card: 'secondary' },
        { l: 'Done', w: 80, f: 0, num: true },
        { l: 'Pending', w: 90, f: 0, num: true },
        { l: 'At risk', w: 80, f: 0, num: true, card: 'secondary' },
        { l: 'Late', w: 70, f: 0, num: true, card: 'secondary' },
        { l: 'Progress', w: 130, f: 0 },
        { l: 'Action', pin: 'end', sort: false },
      ]}
      rows={rows.map((d) => ({
        id: d.key,
        onClick: () => onPick(d.key),
        label: `Show ${d.name}`,
        c: [
          { raw: <b className="text-15 font-semibold text-accent-text">{d.name}</b>, sort: d.name, s: d.t.late ? 'Delayed' : d.t.risk ? 'At risk' : 'On track', ...(d.t.late ? { bad: true } : {}) },
          { v: d.t.total, mono: true },
          { v: d.t.done, mono: true },
          { v: d.t.pending, mono: true },
          { v: d.t.risk, mono: true, ...(d.t.risk ? { tone: 'warn' as const } : {}) },
          { v: d.t.late, mono: true, ...(d.t.late ? { tone: 'bad' as const } : {}) },
          { raw: <Progress pct={d.t.pct} />, sort: d.t.pct },
          { raw: <Btn variant="ghost" size="sm" className={btn.notify} onClick={() => onNotify(d.key)}>Notify lead</Btn> },
        ],
      }))}
      emptyText="Nobody is on the assignment roster yet."
    />
  )
}

const FIRST = 6

const QUEUE_BTN = 'border-transparent bg-accent-soft text-accent-text hover:bg-accent-soft hover:brightness-95'

const NOTIFY_BTN = 'border-transparent bg-hue-violet-soft text-hue-violet-text hover:bg-hue-violet-soft hover:brightness-95'

function useRowBtns() {
  const reference = useVariant() === 'reference'
  return reference ? { queue: QUEUE_BTN, notify: NOTIFY_BTN } : { queue: ROW_BTN, notify: ROW_BTN }
}

export function StaffTable({ members, onQueue, onNotify }: { members: readonly Member[]; onQueue: (id: string) => void; onNotify: (m: Member) => void }) {
  const btn = useRowBtns()
  const [all, setAll] = useState(false)
  const [query, setQuery] = useState('')
  const shown = all || query.trim() || members.length <= FIRST ? members : members.slice(0, FIRST)
  return (
    <DataTable
      noun="people"
      paged={false}
      query={query}
      onQuery={setQuery}
      {...(members.length > FIRST && !query.trim() ? { below: <LinkButton onClick={() => setAll(!all)}>{all ? 'Show fewer' : `View all staff (${members.length})`}</LinkButton> } : {})}
      mobile="cards"
      min={980}
      search="Search by staff member or department"
      cols={[
        { l: 'Staff member', w: 210, f: 0, card: 'primary' },
        { l: 'Department', w: 120, f: 0 },
        { l: 'Assigned', w: 95, f: 0, num: true, card: 'secondary' },
        { l: 'Done', w: 70, f: 0, num: true },
        { l: 'Pending', w: 110, f: 0, num: true, card: 'secondary' },
        { l: 'Late / at risk', w: 140, f: 0, card: 'secondary' },
        { l: 'Load / target', w: 110, f: 0 },
        { l: 'Stage time', w: 100, f: 0 },
        { l: 'Action', pin: 'end', sort: false },
      ]}
      rows={shown.map((x) => {
        const load = x.done + x.pending
        return {
          id: x.id,
          search: `${x.name} ${x.dept}`,
          c: [
            { v: x.name, who: x.name, s: x.away ? 'Not in today' : x.blocked ? `${x.blocked} held up by something else` : 'Nothing held up' },
            { v: x.dept },
            { v: load, mono: true },
            { v: x.done, mono: true },
            { v: x.pending, mono: true, ...(x.carried ? { s: `${x.carried} from previous days` } : {}) },
            { raw: <div className="pl-6">{lateRisk(x.late, x.risk)}</div>, sort: x.late * 100 + x.risk },
            { raw: <div className="w-20"><span className="font-mono tabular-nums">{`${load} / ${x.cap}`}</span><Track pct={x.cap ? (100 * load) / x.cap : 0} tone={load > x.cap ? 'bad' : 'blue'} /></div>, sort: x.cap ? load / x.cap : 0 },
            { v: hoursText(x.hours), sort: x.hours },
            {
              raw: (
                <div className="flex gap-2">
                  <Btn variant="ghost" size="sm" className={btn.queue} onClick={() => onQueue(x.id)}>Queue</Btn>
                  <Btn variant="ghost" size="sm" className={btn.notify} onClick={() => onNotify(x)}>Notify</Btn>
                </div>
              ),
            },
          ],
        }
      })}
      emptyText="Nobody matches. Clear the search to see everyone."
    />
  )
}

export function OrderQueue({ tasks, at, onOpen, onNotify, memberOf, emptyText }: { tasks: readonly Task[]; at: Date; onOpen: (n: string) => void; onNotify: (m: Member) => void; memberOf: (id: string) => Member | undefined; emptyText: string }) {
  const btn = useRowBtns()
  return (
    <DataTable
      noun="stages"
      pageSize={FIRST}
      mobile="cards"
      min={780}
      search="Search by order no., stage or owner"
      cols={[
        { l: 'Order', w: 130, f: 0, card: 'primary' },
        { l: 'Stage / owner', w: 170, f: 0, card: 'secondary' },
        { l: 'Checkpoint timer', w: 160, f: 0, card: 'secondary' },
        { l: 'Reason / status', card: 'secondary' },
        { l: 'Next action', pin: 'end', sort: false },
      ]}
      rows={tasks.map((k) => {
        const who = memberOf(k.ownerId)
        return {
          id: k.id,
          onClick: () => onOpen(k.order),
          label: `Open ${k.order}`,
          search: `${k.order} ${k.stage} ${k.owner}`,
          c: [
            { v: k.order, id: true },
            { v: k.stage, s: k.owner },
            { v: clockText(k, at), tone: k.late ? 'bad' : k.risk ? 'warn' : 'ok', sort: k.at?.getTime() ?? Infinity },
            { v: k.reason, ...(k.hours ? { s: `Stage budget ${hoursText(k.hours)}` } : {}) },
            { raw: who ? <Btn variant="ghost" size="sm" className={btn.notify} onClick={() => onNotify(who)}>Notify member</Btn> : null },
          ],
        }
      })}
      emptyText={emptyText}
    />
  )
}
