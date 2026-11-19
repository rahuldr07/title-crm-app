import { lazy, Suspense, useState, type ReactNode } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useStageName } from '@/domain/company/naming'
import { whoOf } from '@/domain/auth/menu'
import { useGo } from '@/shared/hooks/useGo'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { blockedBy } from '@/shared/lib/buttonProps'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { Loading, SkeletonLines } from '@/shared/ui/Skeleton'
import { YourWish } from '@/shared/ui/Wishes'
import { PunchLine } from '@/shared/ui/clock/PunchClock'
import { PlacePick } from '@/shared/ui/clock/PlacePick'
import { placeName, type Place } from '@/domain/attendance/place'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { UpdateForm } from '@/features/production/my-work/forms/UpdateForm'
import { NeedsYou } from './NeedsYou'
import { MyWaiting } from './MyWaiting'
import { NowCard } from './NowCard'
import { NextUp } from './NextUp'
import { TargetCard } from './TargetCard'
import { ForYou } from './ForYou'
import { leaveToday } from '@/domain/attendance/roster'
import { dueSoonRows, nextLine, nextRow, nowAndNext, type ForYouRow } from './myWork'
import { useLeave, useLeaveTypes } from '@/domain/leave/leaveStore'
import { fromYourDepartment, postUpdate, useUpdates } from './updates'
import { unreadTotal, useChats } from './chats'
import { inArrivalOrder, useDayLoad, useQueue } from '@/domain/orders/dayLoad'
import { curStageOf, isHeld } from '@/domain/assignment/sla'
import { checkedBy, stageKeyOf } from '@/domain/orders/stepView'
import { clockNow, hm, mins, restCheck } from '@/domain/attendance/workingDay'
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
  const queue = whoOf(me).queue
  const doing = queue && part === 'doing'
  const tabs = queue ? (
    <Tabs id="mywork" tabs={[...TABS]} value={TABS[doing ? 1 : 0]} onChange={(t) => go({ to: '/mywork', search: t === TABS[1] ? { part: 'doing' } : {}, replace: true })} />
  ) : undefined
  if (!doing) return account ? <ServerMyWork tabs={tabs} /> : <MyWork tabs={tabs} />
  return (
    <>
      <PageHead title="My work" sub={account ? me.n : me.dep.map(stageName).join(' · ')} tabs={tabs} />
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

function Punch({ away }: { away: string | null }) {
  const { me } = useSession()
  const go = useGo()
  const { toast } = useUi()
  const clock = useTimeclock()
  const mark = clock.markOf(me.id)
  const [pick, setPick] = useState<Place | null>(null)
  const chosen = pick ?? clock.lastPlace[me.id] ?? 'office'
  const onBreak = !!mark?.breakIn && !mark.breakOut
  const worked = mark ? Math.max(0, mins(mark.out ?? clockNow()) - mins(mark.in) - (mark.breakMins ?? 0)) : 0
  const rest = restCheck(mark, clockNow())
  const status = !mark
    ? ({ kind: 'n', label: away ? 'On leave today' : 'Not checked in' } as const)
    : mark.out
      ? ({ kind: 'n', label: 'Checked out' } as const)
      : onBreak
        ? ({ kind: 'r', label: 'On a break' } as const)
        : ({ kind: 'v', label: 'Checked in' } as const)
  return (
    <PunchLine
      status={status}
      figure={`${hm(worked)} worked today${mark && clock.placeToday(me.id) ? ` · ${placeName(clock.placeToday(me.id) ?? 'office')}` : ''}`}
      action={
        !mark ? (
          <>
            <PlacePick value={chosen} onChange={setPick} />
            <Btn variant="secondary" {...blockedBy(away && 'You are on approved leave today, so there is nothing to check in to.')} onClick={() => clock.checkIn(me.id, chosen, (text) => toast({ title: 'Checked in', text }))}>
              Check in
            </Btn>
          </>
        ) : mark.out ? undefined : onBreak ? (
          <Btn variant="secondary" onClick={() => toast({ title: 'Break ended', text: clock.breakEnd(me.id) })}>
            End break
          </Btn>
        ) : (
          <Btn variant="secondary" onClick={() => clock.checkOut(me.id, (text) => toast({ title: 'Checked out', text }))}>
            Check out
          </Btn>
        )
      }
    >
      {rest && !rest.ok ? (
        <p className="m-0 mt-3 text-13">
          {rest.msg} {mark?.out || onBreak ? null : <LinkButton onClick={() => go({ to: '/me/time' })}>Start a break on My time</LinkButton>}
        </p>
      ) : null}
    </PunchLine>
  )
}

function MyWork({ tabs }: { tabs: ReactNode }) {
  const staff = useStaff()
  const { me, can } = useSession()
  const stageName = useStageName()
  const { openModal, closeModal, toast } = useUi()
  const requests = useLeave()
  const kinds = useLeaveTypes()
  const navigate = useGo()
  const updates = useUpdates()
  const wk = useDayLoad(me)
  const unread = unreadTotal(useChats(), me.id)
  const open = inArrivalOrder(useQueue(me))
    .filter((i) => !i.fin && !isHeld(i.o.stt))
    .filter((i, n, all) => all.findIndex((x) => x.o.id === i.o.id) === n)
  const reached = open.find((i) => curStageOf(i.o) === i.stage)
  const { now: cur, started, rest } = nowAndNext(
    [...open].sort((a, b) => a.o.due.getTime() - b.o.due.getTime()),
    (i) => i === reached,
  )
  const next = started ? rest[0] : cur
  const checking = !!checkedBy(stageKeyOf((cur ?? next)?.stage ?? me.dep[0] ?? ''))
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
    ...dueSoonRows(next?.o),
    ...[...fromYourDepartment(updates, me)]
      .sort((a, b) => b.d.getTime() - a.d.getTime())
      .slice(0, 2)
      .map((u) => ({ id: u.id, title: `${whoName(u.who)} · ${u.kind}`, detail: u.b, to: { label: 'See', go: openNeedsYou } })),
    ...(unread ? [{ id: 'chats', title: `${unread} unread message${unread === 1 ? '' : 's'}`, detail: 'From people you work with.', to: { label: 'Read', go: openNeedsYou } }] : []),
  ]

  return (
    <>
      <PageHead title="My work" sub={nextLine(next?.o)} tabs={tabs} />
      <TodayPanel tabs={tabs}>
        <YourWish celebrations={yours} firstName={me.n.split(' ')[0] ?? me.n} />
        {away ? <Banner tone="info" title={away} /> : null}
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-(--stack) min-[1080px]:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-(--stack) max-[1079px]:contents">
            {cur ? (
              <NowCard key={`${cur.o.id}-${cur.stage}`} order={cur.o} started={started} />
            ) : (
              <Card>
                <Empty good title="Your queue is clear">
                  New orders show up here on their own.
                </Empty>
              </Card>
            )}
            <Punch away={away} />
            {cur ? <NextUp rows={rest.slice(0, 4).map((i) => nextRow(i.o))} more={rest.length - 4} checking={checking} /> : null}
            <MyWaiting />
          </div>
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-(--stack) max-[1079px]:contents">
            <TargetCard done={wk.done} target={me.cap} checking={checking} />
            <ForYou rows={forYou} onPost={addUpdate} dept={stageName(me.dep[0] ?? '') || 'your team'} />
          </div>
        </div>
      </TodayPanel>
    </>
  )
}
