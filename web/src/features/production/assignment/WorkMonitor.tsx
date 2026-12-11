import { useMemo, useState } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useDayLoads } from '@/domain/orders/dayLoad'
import { useDesk } from '@/domain/orders/useDesk'
import { useStaff } from '@/domain/people/roster'
import { useGo } from '@/shared/hooks/useGo'
import { now, wallNow } from '@/shared/lib/clock'
import { spanText } from '@/shared/lib/format'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Select } from '@/shared/ui/Controls'
import { DataTable } from '@/shared/ui/DataTable'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { SectionHead } from '@/shared/ui/PageHead'
import { inBar } from '@/shared/ui/style'
import { useUi } from '@/shared/ui/UiProvider'
import { useCopy } from '@/shared/ui/useCopy'
import { clockText, deptRows, leadNote, memberNote, seedMonitor, serverMonitor, SOON_WORDS, totalsOf, watched, type Member, type Monitor, type Task, type Watch } from './monitor'

function Message({ to, text }: { to: string; text: string }) {
  return (
    <div className="grid gap-3">
      <Note>To: {to}</Note>
      <div className="rounded-ctl border border-border bg-surface2 p-3 whitespace-pre-line">{text}</div>
      <Note>Title CRM cannot send alerts yet. Copy the message and send it in chat or Teams.</Note>
    </div>
  )
}

function useNotify() {
  const { openModal, closeModal } = useUi()
  const { copy } = useCopy()
  return (to: string, text: string) =>
    openModal({
      title: 'Message preview',
      size: 'sm',
      body: <Message to={to} text={text} />,
      footer: (
        <>
          <Btn variant="outline" onClick={closeModal}>Cancel</Btn>
          <Btn variant="primary" onClick={() => { copy(text, 'message'); closeModal() }}>Copy message</Btn>
        </>
      ),
    })
}

const Progress = ({ pct }: { pct: number }) => (
  <div>
    <span className="font-mono tabular-nums">{pct}%</span>
    <span className="mt-1 block h-1.5 w-24 overflow-hidden rounded-full bg-surface3" aria-hidden>
      <span className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
    </span>
  </div>
)

function Board({ m, at, loading }: { m: Monitor; at: Date; loading?: boolean }) {
  const navigate = useGo()
  const notify = useNotify()
  const [dept, setDept] = useState('')
  const [watch, setWatch] = useState<Watch>('all')
  const depts = deptRows(m)
  const [picked, setPicked] = useState('')
  const focus = dept || (depts.some((d) => d.dept === picked) ? picked : (depts[0]?.dept ?? ''))
  const people = dept ? m.members.filter((x) => x.dept === dept) : m.members
  const t = totalsOf(people)
  const target = dept || (depts[0]?.dept ?? '')
  const targetT = totalsOf(m.members.filter((x) => x.dept === target))
  const scope = dept || (watch === 'all' ? focus : '')
  const queuePeople = new Set(m.members.filter((x) => !scope || x.dept === scope).map((x) => x.id))
  const queue = watched(m.tasks.filter((k) => k.ownerId && queuePeople.has(k.ownerId)), watch)
  const carried = m.members.filter((x) => queuePeople.has(x.id)).reduce((n, x) => n + x.carried, 0)
  const pick = (w: Watch) => setWatch(watch === w ? 'all' : w)
  const lead = (d: string) => notify(`${d} lead`, leadNote(d, totalsOf(m.members.filter((x) => x.dept === d))))
  const member = (x: Member) => notify(x.name, memberNote(x, m.tasks))
  const memberOf = (k: Task) => m.members.find((x) => x.id === k.ownerId)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Select label="Department" className={inBar} options={[['', 'All departments'] as const, ...m.depts.map((d) => [d, d] as const)]} value={dept} onChange={(v) => { setDept(v); setWatch('all') }} />
        <Note>Track delivery risks, find where work is stuck and act on it.</Note>
      </div>
      <Kpis label="Today’s stage work">
        <Kpi title="Assigned today" value={t.total} detail={`${t.done} completed · ${t.pending} pending`} onClick={() => setWatch('all')} pressed={watch === 'all'} icon="list" />
        <Kpi title="Completion" value={`${t.pct}%`} detail={`${t.done} of ${t.total} tasks`} tone="ok" />
        <Kpi title="At risk" value={t.risk} detail={SOON_WORDS} tone={t.risk ? 'warn' : undefined} icon="clock" onClick={() => pick('risk')} pressed={watch === 'risk'} />
        <Kpi title="Delayed" value={t.late} detail="Checkpoint already missed" tone={t.late ? 'bad' : undefined} icon="alert" onClick={() => pick('late')} pressed={watch === 'late'} />
      </Kpis>
      {target && (targetT.late || targetT.risk) ? (
        <Banner
          tone="warning"
          margin={0}
          title={dept ? `${targetT.late} delayed · ${targetT.risk} at risk in ${dept}` : `${target} needs attention.`}
          action={<Btn variant="primary" size="sm" onClick={() => lead(target)}>Notify {target} lead</Btn>}
        >
          {dept ? 'Look at the earliest checkpoints first. Move work to whoever has room, or clear what it is waiting on, before the next stage is held up.' : `${targetT.late} delayed and ${targetT.risk} at-risk stage tasks. Review the staff workloads below and tell the lead what to do first.`}
        </Banner>
      ) : (
        <Banner tone="success" margin={0} title="Every checkpoint is on track.">Nothing is late or due within the next few hours.</Banner>
      )}
      {!dept ? (
        <section>
          <SectionHead>Department performance</SectionHead>
          <Note bottom={12}>Compare workloads and find the department that needs attention. Pick a row to see its staff.</Note>
          <DataTable
            noun="departments"
            paged={false}
            mobile="cards"
            min={760}
            loading={!!loading}
            features={{ menu: false }}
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
            rows={depts.map((d) => ({
              id: d.dept,
              onClick: () => setPicked(d.dept),
              label: `Show ${d.dept} staff`,
              ...(d.dept === focus ? { className: 'is-back' } : {}),
              c: [
                { v: d.dept, s: d.late ? 'Delayed' : d.risk ? 'At risk' : 'On track', ...(d.late ? { bad: true } : {}) },
                { v: d.total, mono: true },
                { v: d.done, mono: true },
                { v: d.pending, mono: true },
                { v: d.risk, mono: true, ...(d.risk ? { tone: 'warn' as const } : {}) },
                { v: d.late, mono: true, ...(d.late ? { tone: 'bad' as const } : {}) },
                { raw: <Progress pct={d.pct} />, sort: d.pct },
                { raw: <Btn size="sm" onClick={() => lead(d.dept)}>Notify lead</Btn> },
              ],
            }))}
            emptyText="Nobody is on the assignment roster yet."
          />
        </section>
      ) : null}
      <section>
        <SectionHead>{focus} · Staff workload</SectionHead>
        <Note bottom={12}>Work held up by another stage or a waiting status is counted apart, so a late stage is not blamed on the person holding it.</Note>
        <DataTable
          noun="people"
          paged={false}
          mobile="cards"
          min={720}
          loading={!!loading}
          features={{ menu: false }}
          cols={[
            { l: 'Staff member', w: 220, f: 0, card: 'primary' },
            { l: 'Assigned', w: 100, f: 0, num: true, card: 'secondary' },
            { l: 'Done', w: 80, f: 0, num: true },
            { l: 'Pending', w: 90, f: 0, num: true, card: 'secondary' },
            { l: 'Late / at risk', w: 150, f: 0, card: 'secondary' },
            { l: 'Action', pin: 'end', sort: false },
          ]}
          rows={m.members
            .filter((x) => x.dept === focus)
            .map((x) => ({
              id: x.id,
              c: [
                { v: x.name, who: x.name, s: x.away ? 'Not in today' : x.blocked ? `${x.blocked} held up by another stage` : 'Available for assigned work' },
                { v: x.done + x.pending, mono: true },
                { v: x.done, mono: true },
                { v: x.pending, mono: true, ...(x.carried ? { s: `${x.carried} from previous days` } : {}) },
                { raw: <span><span className={x.late ? 'text-danger-text' : undefined}>{x.late} late</span> · <span className={x.risk ? 'text-warning-text' : undefined}>{x.risk} at risk</span></span>, sort: x.late * 100 + x.risk },
                { raw: <Btn size="sm" onClick={() => member(x)}>Notify</Btn> },
              ],
            }))}
          emptyText="Nobody in this department is on the roster."
        />
      </section>
      <section>
        <SectionHead>{watch === 'late' ? 'Delayed stages' : watch === 'risk' ? 'Stages at risk' : `${scope} · Order queue`}</SectionHead>
        <Note bottom={12}>Oldest overdue first, then the nearest checkpoint. The order’s clock never resets here.{carried ? ` ${carried} pending from previous days are counted above but not listed.` : ''}</Note>
        <DataTable
          noun="stages"
          paged={false}
          mobile="cards"
          min={760}
          loading={!!loading}
          features={{ menu: false }}
          cols={[
            { l: 'Order', w: 130, f: 0, card: 'primary' },
            { l: 'Stage / owner', w: 170, f: 0, card: 'secondary' },
            { l: 'Checkpoint timer', w: 160, f: 0, card: 'secondary' },
            { l: 'Reason / status', card: 'secondary' },
            { l: 'Next action', pin: 'end', sort: false },
          ]}
          rows={queue.map((k) => {
            const who = memberOf(k)
            return {
              id: k.id,
              onClick: () => navigate({ to: '/orders/$orderId', params: { orderId: k.order } }),
              label: `Open ${k.order}`,
              c: [
                { v: k.order, id: true },
                { v: k.stage, s: k.owner },
                { v: clockText(k, at), tone: k.late ? 'bad' : k.risk ? 'warn' : 'ok', sort: k.at?.getTime() ?? Infinity },
                { v: k.reason, ...(k.hours ? { s: `Stage budget ${spanText(k.hours * 3600_000)}` } : {}) },
                { raw: who ? <Btn size="sm" onClick={() => member(who)}>Notify member</Btn> : null },
              ],
            }
          })}
          emptyText={watch === 'all' ? 'Nobody here has a stage on the desk.' : 'No stage matches this filter. Pick Assigned today to see them all.'}
        />
      </section>
      <Note>Stage tasks are counted once, in the department that holds them now; these are not customer order totals. A delay caused by missing documents or a late handoff needs clearing, not blame.</Note>
    </div>
  )
}

function SeedMonitorView() {
  const staff = useStaff()
  const people = useMemo(() => staff.filter((p) => p.dep.length > 0 && p.active !== false), [staff])
  const loads = useDayLoads(people)
  const at = now()
  const m = useMemo(() => seedMonitor(people, loads, at), [people, loads, at])
  return <Board m={m} at={at} />
}

function ServerMonitorView() {
  const desk = useDesk()
  const at = wallNow()
  if (desk.isError) {
    return (
      <Card>
        <Empty icon="⚑">The team’s work could not be read. Reload to try again.</Empty>
      </Card>
    )
  }
  const names = new Map((desk.data?.departments ?? []).map((d) => [d.id, d.name]))
  return (
    <>
      <Note bottom={12}>On the server the queue lists the order each person is working now; a full list of every held stage needs a server change.</Note>
      <Board m={serverMonitor(desk.data?.people ?? [], names, at)} at={at} loading={desk.isPending} />
    </>
  )
}

export function WorkMonitor() {
  return useSession().authority === 'server' ? <ServerMonitorView /> : <SeedMonitorView />
}
