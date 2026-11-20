import { useMemo, type ReactNode } from 'react'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { Fault } from '@/shared/ui/Fault'
import { PageHead } from '@/shared/ui/PageHead'
import { SkeletonLines } from '@/shared/ui/Skeleton'
import { WorkDesk } from '@/shared/ui/WorkDesk'
import { PunchCard } from '@/shared/ui/clock/PunchCard'
import { wallNow } from '@/shared/lib/clock'
import { useServerMyWork } from '@/domain/assignment/useAssignmentServer'
import { findServerOrder, useOrderBook } from '@/domain/orders/orderBook'
import { viewQuery } from '@/domain/orders/ordersQuery'
import { useOrdersByNumber } from '@/domain/orders/useOrdersServer'
import { useOrdersList } from '@/domain/orders/useOrdersList'
import { checkedBy, hereOf } from '@/domain/orders/stepView'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { summarise } from '@/domain/assignment/serverQueue'
import { MyWaiting } from './MyWaiting'
import { TodayPanel } from './TodayPanel'
import { NowCard } from './NowCard'
import { NextUp } from './NextUp'
import { TargetCard } from './TargetCard'
import { ForYou } from './ForYou'
import { dueSoonRows, nextLine, nextRow, nowAndNext } from './myWork'

export function ServerMyWork({ tabs }: { tabs: ReactNode }) {
  const work = useServerMyWork()
  const book = useOrderBook()
  const attendance = useAttendanceBook()
  const q = summarise(work.data?.items ?? [], wallNow())
  const feed = useOrdersList(useMemo(() => viewQuery('mine_now', { limit: 100 }), []), { queue: false, grows: false, filtered: false })
  const missing = q.open.filter((i) => !findServerOrder(book, i.number) && !feed.rows.some((o) => o.id === i.number)).map((i) => i.number)
  const fetched = useOrdersByNumber(feed.loading ? [] : missing)
  const mine = q.open.flatMap((i) => {
    const o = findServerOrder(book, i.number)
    return o ? [{ stage: i.stage, due: i.due_at, o, done: o.srv?.stages.find((s) => s.stage === i.stage)?.status === 'finished' }] : []
  })
  const back = feed.rows.flatMap((o) => (o.srv?.sentBack && !mine.some((x) => x.o.id === o.id) ? [{ stage: hereOf(o.srv), due: o.srv.dueIso, o, done: false }] : []))
  const held = [...mine, ...back]
    .filter((x) => !x.done)
    .filter((x, n, all) => all.findIndex((y) => y.o.id === x.o.id) === n)
    .sort((a, b) => a.due.localeCompare(b.due))
  const { now: cur, started, rest } = nowAndNext(held, (x) => !!x.o.srv?.stages.some((s) => s.stage === x.stage && s.workingSince))
  const next = started ? rest[0] : cur
  const checking = !!checkedBy((cur ?? next)?.stage ?? null)
  const reading = work.isLoading || feed.loading || fetched.loading
  const soon = dueSoonRows(next?.o)

  return (
    <>
      <PageHead title="My work" sub={work.isError ? 'Your queue is not available.' : reading ? 'Reading your queue.' : nextLine(next?.o)} tabs={tabs} />
      <TodayPanel tabs={tabs}>
        {attendance.server && attendance.noRecord ? (
          <Banner tone="warning" title="Your account has no staff record">
            There is no time clock for it and no month to count. A company admin can link one under People, on the person’s page.
          </Banner>
        ) : null}
        <Fault text={work.isError ? 'Your queue could not be read from the server. Reload to try again.' : null} />
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-(--stack) min-[1080px]:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-(--stack) max-[1079px]:contents">
            {cur ? (
              <NowCard key={`${cur.o.id}-${cur.stage}`} order={cur.o} started={started} />
            ) : reading ? (
              <Card padded>
                <SkeletonLines lines={3} />
              </Card>
            ) : work.isError ? null : (
              <Card>
                <Empty good title="Your queue is clear">
                  New orders show up here on their own.
                </Empty>
              </Card>
            )}
            {attendance.server && !attendance.noRecord ? <PunchCard quiet /> : null}
            {cur ? <NextUp rows={rest.slice(0, 4).map((x) => nextRow(x.o))} more={rest.length - 4} checking={checking} /> : null}
            <MyWaiting />
          </div>
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-(--stack) max-[1079px]:contents">
            {work.data ? <TargetCard done={q.done + mine.filter((x) => x.done).length} target={work.data.target} checking={checking} /> : null}
            {soon.length ? <ForYou rows={soon} /> : null}
          </div>
        </div>
        <div className="mt-(--stack)">
          <WorkDesk title="People you check" />
        </div>
      </TodayPanel>
    </>
  )
}
