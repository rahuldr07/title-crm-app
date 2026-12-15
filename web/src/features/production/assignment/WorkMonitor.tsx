import { useMemo, useState } from 'react'
import { useServerCapacity } from '@/domain/assignment/useAssignmentServer'
import { useSession } from '@/domain/auth/SessionProvider'
import { useDayLoads } from '@/domain/orders/dayLoad'
import { useDesk } from '@/domain/orders/useDesk'
import { useStaff } from '@/domain/people/roster'
import { useGo } from '@/shared/hooks/useGo'
import { useVariant } from '@/shared/lib/appearance'
import { now, wallNow } from '@/shared/lib/clock'
import { Empty } from '@/shared/ui/Banner'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Select } from '@/shared/ui/Controls'
import { Note } from '@/shared/ui/Layout'
import { SectionHead } from '@/shared/ui/PageHead'
import { inBar } from '@/shared/ui/style'
import { useUi } from '@/shared/ui/UiProvider'
import { useCopy } from '@/shared/ui/useCopy'
import { byUrgency, deptRows, seedMonitor, serverMonitor, totalsOf, type Member, type Monitor } from './monitor'
import { CapacityChart, DeadlineChart, DelayDrivers, HealthChart, WorkloadChart, type ChartRow } from './MonitorCharts'
import { MAIN_COLOURS, Metric, Metrics, Notice } from './MonitorLook'
import { inWatch, leadNote, memberNote, ordered, RISK_WORDS, share, WATCH_TITLE, type Watch } from './monitorViews'
import { DeptTable, Insights, OrderQueue, StaffTable } from './MonitorParts'

function useNotify() {
  const { openModal, closeModal } = useUi()
  const { copy } = useCopy()
  return (to: string, text: string) =>
    openModal({
      title: 'Message preview',
      size: 'sm',
      body: (
        <div className="grid gap-3">
          <Note>To: {to}</Note>
          <div className="rounded-ctl border border-border bg-surface2 p-3 whitespace-pre-line">{text}</div>
          <Note>Title CRM cannot send alerts yet. Copy the message and send it in chat or Teams.</Note>
        </div>
      ),
      footer: (
        <>
          <Btn variant="outline" onClick={closeModal}>Cancel</Btn>
          <Btn variant="primary" onClick={() => { copy(text, 'message'); closeModal() }}>Copy message</Btn>
        </>
      ),
    })
}

const SECTIONS = [
  ['wm-overview', 'Overview'],
  ['wm-departments', 'Departments'],
  ['wm-staff', 'Staff workload'],
  ['wm-queue', 'Priority orders'],
] as const

const jump = (id: string) => {
  const el = document.getElementById(id)
  el?.scrollIntoView({ block: 'start' })
  el?.focus({ preventScroll: true })
}

function Board({ m, at, loading, note }: { m: Monitor; at: Date; loading?: boolean; note?: string }) {
  const navigate = useGo()
  const reference = useVariant() === 'reference'
  const notify = useNotify()
  const [dept, setDept] = useState('')
  const [watch, setWatchRaw] = useState<Watch>('all')
  const [person, setPerson] = useState<string | null>(null)
  const people = dept ? m.members.filter((x) => x.dept === dept) : m.members
  const ids = new Set(people.map((x) => x.id))
  const tasks = m.tasks.filter((k) => ids.has(k.ownerId))
  const t = totalsOf(people)
  const depts: ChartRow[] = deptRows(m).map((d) => ({ key: d.dept, name: d.dept, t: d }))
  const rows: ChartRow[] = dept ? byUrgency(people).map((x) => ({ key: x.id, name: x.name, t: totalsOf([x]) })) : depts
  const target = dept || (depts[0]?.key ?? '')
  const targetT = totalsOf(m.members.filter((x) => x.dept === target))
  const queue = ordered(tasks.filter((k) => (!person || k.ownerId === person) && inWatch(k, watch, at)))
  const carried = people.filter((x) => !person || x.id === person).reduce((n, x) => n + x.carried, 0)
  const memberOf = (id: string) => m.members.find((x) => x.id === id)
  const setWatch = (w: Watch) => {
    setWatchRaw(w)
    setPerson(null)
  }
  const toQueue = (w: Watch) => {
    setWatch(w)
    jump('wm-queue')
  }
  const pickDept = (d: string) => {
    setDept(d)
    setWatch('all')
  }
  const pickPerson = (id: string) => {
    setWatchRaw('all')
    setPerson(id)
    jump('wm-queue')
  }
  const lead = (d: string) => notify(`${d} lead`, leadNote(d, totalsOf(m.members.filter((x) => x.dept === d))))
  const member = (x: Member) => notify(x.name, memberNote(x, m.tasks))
  const open = (n: string) => navigate({ to: '/orders/$orderId', params: { orderId: n } })
  const who = person ? memberOf(person) : undefined
  const filtered = watch !== 'all' || !!person
  const scope = dept || 'All departments'
  const ranked = byUrgency(people)

  return (
    <div className="flex min-w-0 flex-col gap-4" id="wm-overview" tabIndex={-1} style={reference ? undefined : MAIN_COLOURS}>
      <div>
        <span className="text-13 font-semibold">Operations dashboard</span>
        <Note>Delivery health, team performance and priority work in one place.</Note>
      </div>
      {reference ? (
  <nav aria-label="Work monitor sections" className="grid grid-cols-2 gap-3 @min-[48rem]:grid-cols-4">
          {SECTIONS.filter(([id]) => id !== 'wm-departments' || !dept).map(([id, label]) => (
            <Btn key={id} variant="ghost" className="h-auto justify-start rounded-card border border-(--wm-line2) bg-(--wm-tile) px-4 py-3 font-semibold text-(--wm-tile-ink) hover:bg-(--wm-tile) hover:brightness-95" onClick={() => jump(id)}>
              {label}
            </Btn>
          ))}
        </nav>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Select label="Department" className={inBar} options={[['', 'All departments'] as const, ...m.depts.map((d) => [d, d] as const)]} value={dept} onChange={pickDept} />
        {reference ? null : (
          <nav aria-label="Work monitor sections" className="flex flex-wrap items-center gap-1">
            {SECTIONS.filter(([id]) => id !== 'wm-departments' || !dept).map(([id, label]) => (
              <Btn key={id} variant="ghost" size="sm" onClick={() => jump(id)}>{label}</Btn>
            ))}
          </nav>
        )}
        <span className="ml-auto text-13">
          Viewing: <b>{scope}</b>
          {dept ? <> · <LinkButton onClick={() => pickDept('')}>Clear department</LinkButton></> : null}
        </span>
      </div>
      {note ? <Note>{note}</Note> : null}
      <Metrics>
        <Metric title="Assigned today" icon="tasks" tone="blue" value={t.total} sub={`${t.done} completed · ${t.pending} pending`} pct={t.pct} onClick={() => setWatch('all')} pressed={watch === 'all' && !person} />
        <Metric title="Completion rate" icon="check" tone="good" value={`${t.pct}%`} sub={`${t.done} of ${t.total} stage tasks`} pct={t.pct} />
        <Metric title="At risk" icon="risk" tone="warn" value={t.risk} sub={RISK_WORDS} pct={share(t.risk, t.total)} onClick={() => toQueue(watch === 'risk' ? 'all' : 'risk')} pressed={watch === 'risk'} />
        <Metric title="Overdue" icon="late" tone="bad" value={t.late} sub="Checkpoint passed" pct={share(t.late, t.total)} onClick={() => toQueue(watch === 'late' ? 'all' : 'late')} pressed={watch === 'late'} />
      </Metrics>
      {t.late + t.risk && target ? (
        <Notice clear={false} title={dept ? `${targetT.late} overdue · ${targetT.risk} at risk in ${dept}` : `${target} needs attention.`} action={<Btn variant="primary" size="sm" onClick={() => lead(target)}>Notify {target} lead</Btn>}>
          {dept ? 'Look at the earliest checkpoints first. Move work to whoever has room, or clear what it waits on, before the next stage is held up.' : `${targetT.late} overdue and ${targetT.risk} at-risk stage tasks. Review the staff workloads and tell the lead what comes first.`}
        </Notice>
      ) : (
        <Notice clear title="Every checkpoint is on track.">Nothing in this view is overdue or due within the next few hours.</Notice>
      )}
      <div className="grid gap-4 @min-[52rem]:grid-cols-2">
        <WorkloadChart
          rows={rows}
          title={dept ? 'Workload by team member' : 'Workload by department'}
          {...(dept ? {} : { onPick: pickDept })}
          foot={
            <>
              <span>{dept ? <><b>{people.length}</b> team members · {t.total} tasks assigned</> : <><b>All departments</b> · Pick a department to see its people</>}</span>
              <LinkButton onClick={() => (dept ? pickDept('') : jump('wm-staff'))}>{dept ? 'All departments ›' : 'View staff ›'}</LinkButton>
            </>
          }
        />
        <HealthChart t={t} watch={watch} onWatch={toQueue} />
      </div>
      <DelayDrivers tasks={tasks} />
      <Insights
        depts={dept ? null : depts}
        members={ranked}
        tasks={tasks}
        t={t}
        deptOf={(id) => memberOf(id)?.dept ?? ''}
        pickDept={pickDept}
        pickPerson={pickPerson}
        openOrder={open}
        showHeld={() => toQueue('blocked')}
      />
      <div className="grid gap-4 @min-[52rem]:grid-cols-2">
        <DeadlineChart tasks={tasks} at={at} watch={watch} onWatch={toQueue} />
        <CapacityChart rows={rows} t={t} />
      </div>
      {!dept ? (
        <section id="wm-departments" tabIndex={-1}>
          <SectionHead>Department performance</SectionHead>
          <Note bottom={12}>Compare workloads and find the department that needs attention. Pick a row to see it alone.</Note>
          <DeptTable rows={depts} onPick={pickDept} onNotify={lead} />
        </section>
      ) : null}
      <section id="wm-staff" tabIndex={-1}>
        <SectionHead>{`${scope} · Staff workload and capacity`}</SectionHead>
        <Note bottom={12}>Most urgent first. Work held up by a waiting status or an earlier stage is shown apart from the person’s own queue.</Note>
        <StaffTable members={ranked} onQueue={pickPerson} onNotify={member} />
      </section>
      <section id="wm-queue" tabIndex={-1}>
        <SectionHead action={filtered ? <Btn variant="outline" size="sm" onClick={() => setWatch('all')}>Clear filter</Btn> : undefined}>
          {watch !== 'all' ? WATCH_TITLE[watch] : who ? `${who.name} · Priority orders` : `${scope} · Priority orders`}
        </SectionHead>
        <Note bottom={12}>
          {`${queue.length} ${queue.length === 1 ? 'stage' : 'stages'}. Oldest overdue first, then the nearest checkpoint; the order’s clock never resets here.`}
          {carried ? ` ${carried} pending from previous days are counted above but not listed.` : ''}
        </Note>
        {loading ? null : <OrderQueue tasks={queue} at={at} onOpen={open} onNotify={member} memberOf={memberOf} emptyText={filtered ? 'No stage matches this filter. Clear it to see them all.' : 'Nobody here has a stage on the desk.'} />}
      </section>
      <Note>Stage tasks are counted once, under the first department of the person who holds them; these are not customer order totals. A delay caused by missing documents or a late handoff needs clearing, not blame.</Note>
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
  const capacity = useServerCapacity()
  const at = wallNow()
  if (desk.isError) {
    return (
      <Card>
        <Empty icon="⚑">The team’s work could not be read. Reload to try again.</Empty>
      </Card>
    )
  }
  const names = new Map((desk.data?.departments ?? []).map((d) => [d.id, d.name]))
  const caps = new Map((capacity.data?.people ?? []).map((p) => [p.name, p.target]))
  return (
    <Board
      m={serverMonitor(desk.data?.people ?? [], names, caps, at)}
      at={at}
      loading={desk.isPending}
      note="On the server the queue lists the order each person is working now, and stage time is not known; a full list of every held stage needs a server change."
    />
  )
}

export function WorkMonitor() {
  return useSession().authority === 'server' ? <ServerMonitorView /> : <SeedMonitorView />
}
