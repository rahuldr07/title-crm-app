import { useGo } from '@/shared/hooks/useGo'
import { LateChip } from '@/shared/ui/Chip'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { CopyButton } from '@/shared/ui/CopyButton'
import { DataTable } from '@/shared/ui/DataTable'
import { Fault } from '@/shared/ui/Fault'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead } from '@/shared/ui/PageHead'
import { Zone } from '@/shared/ui/Zone'
import { WorkButton } from '@/shared/ui/WorkButton'
import { WorkDesk } from '@/shared/ui/WorkDesk'
import { PunchStrip } from '@/shared/ui/clock/PunchStrip'
import { wallNow } from '@/shared/lib/clock'
import { fmtDT } from '@/shared/lib/format'
import { useSession } from '@/domain/auth/SessionProvider'
import { STAGE_LABEL } from '@/domain/assignment/assignment.api'
import { useServerMyWork } from '@/domain/assignment/useAssignmentServer'
import { useOrderBook } from '@/domain/orders/orderBook'
import { dueMeta } from '@/domain/orders/orderState'
import { etWall } from '@/domain/orders/orders.map'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { ServerMyMonth } from './ServerMyMonth'
import { ServerLeaveLeft } from './ServerLeaveLeft'
import { greeting } from './myDay'
import { isBehind, statusWords, summarise, workedFirst } from './serverQueue'
import { WorkingNow } from './WorkingNow'
import { MyWaiting } from './MyWaiting'

function When({ at, now }: { at: string | null; now: Date }) {
  if (!at) return <span>—</span>
  const shown = etWall(at)
  const { tone, rel, late } = dueMeta(new Date(at), undefined, undefined, now)
  return (
    <span className={`tf-due tf-due--${tone}`}>
      <span className="tf-due__when">
        {fmtDT(shown)} <Zone z="ET" />
      </span>
      {late && tone === 'late' ? <LateChip for={late} /> : <span className="tf-due__rel">{rel}</span>}
    </span>
  )
}

export function ServerMyWork() {
  const navigate = useGo()
  const { me } = useSession()
  const work = useServerMyWork()
  const book = useOrderBook()
  const attendance = useAttendanceBook()
  const now = wallNow()
  const items = work.data?.items ?? []
  const q = summarise(items, now)
  const target = work.data?.target ?? null
  const load = work.data?.load ?? 0
  const stages = [...new Set(items.map((i) => STAGE_LABEL[i.stage]))]
  const propertyOf = (number: string) => book.orders?.find((o) => o.id === number)
  const open = (number: string) => navigate({ to: '/orders/$orderId', params: { orderId: number } })
  const worked = (i: (typeof items)[number]) => !!propertyOf(i.number)?.srv?.stages.some((s) => s.stage === i.stage && s.workingSince)
  const queue = workedFirst(q.open, worked)
  const noRecord = attendance.server && attendance.noRecord
  const working = queue.find(worked)
  const nowOrder = working ? propertyOf(working.number) : undefined

  return (
    <>
      <PageHead
        band
        title={`Good ${greeting(now.getHours())}, ${me.n.split(' ')[0]}`}
        sub={[stages.join(' · '), target == null ? '' : `target ${target} a day`].filter(Boolean).join(' · ') || undefined}
        actions={
          <>
            <Btn variant="outline" onClick={() => navigate({ to: '/orders' })}>
              All orders
            </Btn>
            <Btn variant="ghost" onClick={() => navigate({ to: '/myperf' })}>
              How I’m doing
            </Btn>
          </>
        }
        figures={
          <Kpis strip>
            <Kpi title="To do" icon="target" value={q.open.length} detail={q.open.length ? 'stages waiting on you' : 'nothing waiting'} />
            <Kpi
              title="Behind"
              icon="alert"
              value={q.behind}
              valueTone={q.behind ? 'bad' : 'ok'}
              tone={q.behind ? 'bad' : undefined}
              detail="past their checkpoint"
            />
            <Kpi title="Finished" icon="check" value={q.done} valueTone="ok" detail="of the stages planned for today" />
            <Kpi
              title="Today’s load"
              value={target == null ? load : `${load} / ${target}`}
              detail={target == null ? 'no daily target set' : `${Math.max(0, target - load)} more fit today`}
            />
          </Kpis>
        }
      />

      <div className="flex flex-col gap-4">
        {noRecord ? (
          <Banner tone="warning" title="Your account has no staff record">
            There is no time clock for it and no month to count. A company admin can link one under Company, Staff.
          </Banner>
        ) : attendance.server ? (
          <PunchStrip />
        ) : null}

        <Fault text={work.isError ? 'Your queue could not be read from the server. Reload to try again.' : null} />

        {working && nowOrder ? <WorkingNow order={nowOrder} stage={working.stage} checkpoint={working.checkpoint_at} onOpen={() => open(working.number)} /> : null}

        <Card>
          <CardHead title={`Your queue · ${q.open.length} to do`} actions={<span className="text-13">Your status (working or idle) is visible to QC and your lead.</span>} />
          <DataTable
            frame={false}
            noun="stages"
            mobile="cards"
            min={760}
            loading={work.isLoading}
            cols={[{ l: 'Order', w: 150, f: 0 }, { l: 'Your stage', w: 130, f: 0 }, { l: 'Property' }, { l: 'Your checkpoint', w: 190, f: 0 }, { l: 'Due', w: 190, f: 0 }, { l: 'Work', w: 130, f: 0, pin: 'end' as const }]}
            rows={queue.map((i) => {
              const o = propertyOf(i.number)
              return {
                id: `${i.order_id}-${i.stage}`,
                ...(isBehind(i, now) || worked(i) ? { className: [isBehind(i, now) && 'is-late', worked(i) && 'is-flagged'].filter(Boolean).join(' ') } : {}),
                onClick: () => open(i.number),
                label: `Open order ${i.number}`,
                search: [i.number, o?.prop ?? '', o?.co ?? ''].join(' '),
                c: [
                  {
                    v: (
                      <span className="inline-flex items-center gap-1">
                        {i.number}
                        <CopyButton value={i.number} what="order number" />
                      </span>
                    ),
                    id: true,
                    sort: i.number,
                  },
                  { v: STAGE_LABEL[i.stage], s: statusWords(i.order_status) === STAGE_LABEL[i.stage] ? undefined : `order at ${statusWords(i.order_status)}`, sort: i.stage },
                  { v: o?.prop || '—', s: [o?.co, o?.st].filter(Boolean).join(', ') },
                  { raw: <When at={i.checkpoint_at} now={now} />, sort: i.checkpoint_at ?? '' },
                  { raw: <When at={i.due_at} now={now} />, sort: i.due_at },
                  { raw: o ? <WorkButton order={o} stage={i.stage} /> : <span className="text-13">loading…</span> },
                ],
              }
            })}
            emptyText="Nothing is waiting on you. New stages land here the moment the engine gives them to you."
          />
        </Card>

        <MyWaiting />

        <WorkDesk />

        <div className="grid items-start gap-4 min-[900px]:grid-cols-2">
          {noRecord ? null : <ServerMyMonth />}
          <ServerLeaveLeft />
        </div>
      </div>
    </>
  )
}
