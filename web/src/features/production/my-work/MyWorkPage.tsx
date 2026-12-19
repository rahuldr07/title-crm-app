import { lazy, Suspense, useMemo, type ReactNode } from 'react'
import { BestPerformer } from '@/shared/ui/BestPerformer'
import { useSearch } from '@tanstack/react-router'
import { useStageName } from '@/domain/company/naming'
import { whoOf } from '@/domain/auth/menu'
import { useVariant } from '@/shared/lib/appearance'
import { useGo } from '@/shared/hooks/useGo'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { Loading, SkeletonLines } from '@/shared/ui/Skeleton'
import { YourWish } from '@/shared/ui/Wishes'
import { Checkin } from '@/shared/ui/clock/Checkin'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { UpdateForm } from '@/features/production/my-work/forms/UpdateForm'
import { NeedsYou } from './NeedsYou'
import { MyWaiting } from './MyWaiting'
import { NowCard } from './NowCard'
import { NextUp } from './NextUp'
import { TargetCard } from './TargetCard'
import { ForYou } from './ForYou'
import { leaveToday } from '@/domain/attendance/roster'
import { dueSoonRows, nextRow, nowAndNext, type ForYouRow } from './myWork'
import { useLeave, useLeaveTypes } from '@/domain/leave/leaveStore'
import { fromYourDepartment, postUpdate, useUpdates } from './updates'
import { unreadTotal, useChats } from './chats'
import { useDayLoad } from '@/domain/orders/dayLoad'
import { myQueue } from '@/domain/orders/ordersFilter'
import { viewQuery } from '@/domain/orders/ordersQuery'
import { useOrdersList } from '@/domain/orders/useOrdersList'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { checkedBy, stageKeyOf } from '@/domain/orders/stepView'
import { celebrationsWithin } from '@/domain/people/celebrations'
import { now } from '@/shared/lib/clock'
import { useStaff, whoName } from '@/domain/people/roster'
import { ServerMyWork } from './ServerMyWork'
import { TodayPanel } from './TodayPanel'

const Doing = lazy(() => import('./doing/Doing').then((m) => ({ default: m.Doing })))
const ServerDoing = lazy(() => import('./doing/ServerDoing').then((m) => ({ default: m.ServerDoing })))

const TABS = ['Today', 'How I’m doing'] as const

export default function MyWorkRoute() {
  const { account, me } = useSession()
  const { part } = useSearch({ from: '/mywork' })
  const go = useGo()
  const stageName = useStageName()
  const reference = useVariant() === 'reference'
  const queue = whoOf(me).queue
  const doing = queue && part === 'doing'
  const tabs = queue ? (
    <Tabs id="mywork" tabs={[...TABS]} value={TABS[doing ? 1 : 0]} onChange={(t) => go({ to: '/mywork', search: t === TABS[1] ? { part: 'doing' } : {}, replace: true })} />
  ) : undefined
  if (!doing) return account ? <ServerMyWork tabs={tabs} /> : <MyWork tabs={tabs} />
  return (
    <>
      <PageHead title="My work" sub={reference ? 'See what needs attention and what to work on next.' : account ? me.n : me.dep.map(stageName).join(' · ')} tabs={tabs} />
      <TabPanel id="mywork" index={1}>
        <Suspense
          fallback={
            <Loading>
              <div className="mb-(--stack) grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-(--stack)">
                {[0, 1, 2, 3].map((i) => (
                  <SkeletonLines key={i} lines={2} />
                ))}
              </div>
              <Card padded>
                <SkeletonLines lines={7} className="h-[235px]" />
              </Card>
            </Loading>
          }
        >
          {account ? <ServerDoing /> : <Doing />}
        </Suspense>
      </TabPanel>
    </>
  )
}

function MyWork({ tabs }: { tabs: ReactNode }) {
  const staff = useStaff()
  const { me, can } = useSession()
  const stageName = useStageName()
  const reference = useVariant() === 'reference'
  const { openModal, closeModal, toast } = useUi()
  const requests = useLeave()
  const kinds = useLeaveTypes()
  const navigate = useGo()
  const updates = useUpdates()
  const wk = useDayLoad(me)
  const unread = unreadTotal(useChats(), me.id)
  const mark = useTimeclock().markOf(me.id)
  const open = myQueue(useOrdersList(useMemo(() => viewQuery('mine-now', { limit: 100 }), []), { queue: false, grows: false, filtered: false }).rows, me.id)
  const { now: cur, started, rest } = nowAndNext(open, (i) => i === open[0] && !i.waits && !!mark && !mark.out)
  const checking = !!checkedBy(stageKeyOf(cur?.stage ?? me.dep[0] ?? ''))
  const away = leaveToday(requests, kinds, me.id, now())
  const yours = celebrationsWithin(staff, now(), 7).filter((c) => c.person.id === me.id && c.inDays === 0)

  const openNeedsYou = () => openModal({ title: 'Needs you', body: <NeedsYou me={me} /> })

  const addUpdate = () =>
    openModal({
      title: 'Add an update',
      body: (
        <UpdateForm
          onCancel={closeModal}
          onSubmit={(kind, body) => {
            postUpdate(me.id, kind, body)
            closeModal()
            toast({
              title: 'Update posted',
              rec: kind,
              text: 'It cannot be edited now, which is what makes it worth reading back.',
            })
          }}
        />
      ),
    })

  if (!me.dep.length && !open.length)
    return (
      <>
        <PageHead title="My work" sub="You are not in a department yet." />
        <Banner tone="info" title="You are not in a department, so no orders come to you" action={can('people') ? <Btn onClick={() => navigate({ to: '/people' })}>Open People</Btn> : undefined}>
          {can('people') ? 'Work goes only to people in a department. Add yourself to one under People to get a queue and a daily target here.' : 'Work goes only to people in a department. Ask a company admin to add you to one.'}
        </Banner>
      </>
    )

  const forYou: ForYouRow[] = [
    ...dueSoonRows(rest[0]?.o),
    ...[...fromYourDepartment(updates, me)]
      .sort((a, b) => b.d.getTime() - a.d.getTime())
      .filter((u, n, all) => all.findIndex((x) => x.b === u.b) === n)
      .slice(0, 2)
      .map((u) => ({ id: u.id, title: `${whoName(u.who)} · ${u.kind}`, detail: u.b, to: { label: reference ? 'Read update' : 'See', go: openNeedsYou } })),
    ...(unread ? [{ id: 'chats', title: `${unread} unread message${unread === 1 ? '' : 's'}`, detail: 'From people you work with.', to: { label: 'Read', go: openNeedsYou } }] : []),
  ]

  return (
    <>
      <PageHead title="My work" {...(reference ? { sub: 'See what needs attention and what to work on next.' } : {})} tabs={tabs} />
      <TodayPanel tabs={tabs}>
        <Checkin />
        <YourWish celebrations={yours} firstName={me.n.split(' ')[0] ?? me.n} />
        {away ? <Banner tone="info" title={away} /> : null}
        {reference ? <TargetCard done={wk.done} target={me.cap} checking={checking} before={!mark} /> : null}
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-(--stack) min-[1080px]:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-(--stack) max-[1079px]:contents">
            {cur ? (
              <NowCard key={`${cur.o.id}-${cur.stage}`} order={cur.o} started={started} waits={cur.waits} />
            ) : (
              <Card>
                <Empty good title="Your queue is clear">
                  New orders show up here on their own.
                </Empty>
              </Card>
            )}
            {cur ? <NextUp rows={rest.slice(0, 4).map((i) => nextRow(i.o))} more={rest.length - 4} checking={checking} /> : null}
            <MyWaiting />
          </div>
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-(--stack) max-[1079px]:contents">
            {reference ? null : <TargetCard done={wk.done} target={me.cap} checking={checking} before={!mark} />}
            <BestPerformer />
            <ForYou rows={forYou} onPost={addUpdate} {...(reference ? {} : { dept: stageName(me.dep[0] ?? '') || 'your team' })} />
          </div>
        </div>
      </TodayPanel>
    </>
  )
}
