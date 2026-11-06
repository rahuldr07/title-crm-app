import { useStageName } from '@/domain/company/naming'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { blockedBy } from '@/shared/lib/buttonProps'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead } from '@/shared/ui/PageHead'
import { focusSection } from '@/shared/ui/focus'
import { TeamWishes, YourWish } from '@/shared/ui/Wishes'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { UpdateForm } from '@/features/production/my-work/forms/UpdateForm'
import { SwapForm } from '@/features/production/my-work/forms/SwapForm'
import { OvertimeForm } from '@/features/production/my-work/forms/OvertimeForm'
import { NeedsYou } from './NeedsYou'
import { MyHero } from './MyHero'
import { LeaveCard, MonthCard } from './MonthLeave'
import { PunchStrip } from '@/shared/ui/clock/PunchStrip'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { DaySizingDetail, FinishedTodayDetail, PastCheckpointDetail } from './MyWorkDetails'
import { YourUpdatesCard } from './YourUpdatesCard'
import { MyQueue } from './MyQueue'
import { FinishedToday } from './FinishedToday'
import { YourQualityCard } from './YourQualityCard'
import { WhereYouFitCard } from './WhereYouFitCard'
import { greeting, leaveToday } from './myDay'
import { useLeave, useLeaveTypes } from '@/domain/leave/leaveStore'
import { fromYourDepartment, postUpdate, useUpdates } from './updates'
import { unreadTotal, useChats } from './chats'
import { useLiveWork } from '@/domain/orders/liveWork'
import { inArrivalOrder, useDayLoad, useQueue } from '@/domain/orders/dayLoad'
import { orderPlan } from '@/domain/assignment/sla'
import { useQcRules } from '@/domain/quality/qcRules'
import { DEFAULT_RANGE, inRange, resolveRange } from '@/shared/lib/range'
import { useQcLog } from '@/shared/hooks/useQcLog'
import { clockNow, restCheck, shiftOf, worked } from '@/domain/attendance/workingDay'
import { qcAverage, scoreBand } from '@/domain/quality/quality'
import { celebrationsWithin } from '@/domain/people/celebrations'
import { now } from '@/shared/lib/clock'
import { useStaff, whoName } from '@/domain/people/roster'

export default function MyWork() {
  const staff = useStaff()
  const { me, can } = useSession()
  const stageName = useStageName()
  const { openModal, closeModal, toast } = useUi()
  const clock = useTimeclock()
  const attendance = useAttendanceBook()
  const leaveBook = useLeaveBook()
  const requests = useLeave()
  const kinds = useLeaveTypes()
  const navigate = useGo()
  const qcLog = useQcLog()
  const updates = useUpdates()
  const { dwork } = useLiveWork()
  const wk = useDayLoad(me)
  const mine = inArrivalOrder(useQueue(me))
  const open = mine.filter((i) => !i.fin)
  const finished = mine.filter((i) => i.fin)
  const risky = open.map((i) => ({ i, p: orderPlan(i.o) })).filter((x) => x.p.doomed || x.p.behind)

  const range = resolveRange(DEFAULT_RANGE)
  const rated = (qcLog.data ?? []).filter((x) => x.onName === me.n && inRange(x.d, range))
  const showScores = useQcRules().find((r) => r.k === 'see')?.on ?? false
  const qavg = qcAverage(rated)
  const band = showScores && qavg !== null ? scoreBand(qavg) : null

  const shift = shiftOf(me)
  const mark = clock.markOf(me.id)
  const away = attendance.server ? null : leaveToday(requests, kinds, me.id, now())
  const rest = restCheck(mark, clockNow())

  const wishes = celebrationsWithin(staff, now(), 7)
  const yours = wishes.filter((c) => c.person.id === me.id && c.inDays === 0)
  const theirs = wishes.filter((c) => c.person.id !== me.id)

  const myUpdates = updates.filter((u) => u.who === me.id).slice(0, 4)
  const deptUpdates = fromYourDepartment(updates, me)
  const unread = unreadTotal(useChats(), me.id)

  const workedToday = mark?.out ? worked(mark) - (mark.breakMins ?? 0) : 0

  const askSwap = () => {
    const peers = staff.filter((x) => x.id !== me.id && x.active !== false && x.dep.some((d) => me.dep.includes(d)))
    if (!peers.length)
      return toast({
        tone: 'warn',
        title: 'Nobody to swap with',
        text: 'Nobody else is in your department.',
      })
    openModal({
      title: 'Ask someone to take a shift',
      body: (
        <SwapForm
          peers={peers}
          onCancel={closeModal}
          onSubmit={(to, date, why) => {
            const refused = clock.requestSwap(me.id, to, date, why)
            if (refused) return refused
            closeModal()
            toast({
              title: 'Swap sent to your manager',
              rec: date,
              text: `${whoName(to)} covers if they approve.`,
            })
            return null
          }}
        />
      ),
    })
  }

  const raiseOvertime = () =>
    openModal({
      title: 'Claim overtime',
      body: (
        <OvertimeForm
          workedMins={workedToday}
          onCancel={closeModal}
          onSubmit={(date, minutes, why) => {
            const refused = clock.claimOvertime(me.id, date, minutes, why)
            if (refused) return refused
            closeModal()
            toast({
              title: 'Overtime sent for approval',
              rec: date,
              text: `${minutes} minutes, with your reason.`,
            })
            return null
          }}
        />
      ),
    })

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

  const openNeedsYou = () => openModal({ title: 'Needs you', body: <NeedsYou me={me} /> })

  const myDone = () =>
    openModal({
      title: `Finished today: ${finished.length}`,
      body: <FinishedTodayDetail finished={finished} pct={wk.pct} />,
    })

  const myLate = () =>
    openModal({
      title: `Past a checkpoint — ${risky.length}`,
      body: <PastCheckpointDetail risky={risky} />,
      footer: (
        <>
          <Btn
            variant="outline"
            onClick={() => {
              closeModal()
              focusSection('mwQueue')
            }}
          >
            Your queue
          </Btn>
          <Btn onClick={closeModal}>Close</Btn>
        </>
      ),
    })

  const myCapacity = () =>
    openModal({
      title: 'How your day is sized',
      body: <DaySizingDetail me={me} day={wk} />,
    })

  const heroActions = (
    <>
      {!mark ? (
        <Btn variant="hero" {...blockedBy(away && 'You are on approved leave today, so there is nothing to check in to.')} onClick={() => clock.checkIn(me.id, (text) => toast({ title: 'Checked in', text }))}>
          Check in
        </Btn>
      ) : !mark.out ? (
        <>
          {mark.breakIn && !mark.breakOut ? (
            <Btn variant="hero" onClick={() => toast({ title: 'Break ended', text: clock.breakEnd(me.id) })}>
              End break
            </Btn>
          ) : (
            <Btn variant="inverse" onClick={() => toast({ title: 'Break started', text: clock.breakStart(me.id) })}>
              Start break
            </Btn>
          )}
          <Btn variant="inverse" onClick={() => clock.checkOut(me.id, (text) => toast({ title: 'Checked out', text }))}>
            Check out
          </Btn>
        </>
      ) : (
        <Btn variant="inverse" onClick={raiseOvertime}>
          Claim overtime
        </Btn>
      )}
      <Btn variant="inverse" onClick={askSwap}>
        Swap a shift
      </Btn>
    </>
  )

  if (!me.dep.length && !open.length)
    return (
      <>
        <PageHead title={`Good ${greeting(now().getHours())}, ${me.n.split(' ')[0]}`} sub="No department" />
        <Banner tone="info" title="You are not in a department, so no stages come to you" action={can('people') ? <Btn onClick={() => navigate({ to: '/company', search: { tab: 'Staff' } })}>Open Staff</Btn> : undefined}>
          The engine gives work only to people in a department. Add yourself to one under Company › Staff to get a queue and a daily target here.
        </Banner>
      </>
    )

  return (
    <>
      <PageHead
        title={`Good ${greeting(now().getHours())}, ${me.n.split(' ')[0]}`}
        sub={`${me.dep.map(stageName).join(' · ') || 'No department'} · target ${me.cap} a day`}
        actions={
          <>
            <Btn variant="outline" onClick={openNeedsYou}>
              Needs you
              {deptUpdates.length + unread ? ` · ${deptUpdates.length + unread} new` : ''}
            </Btn>
            <Btn
              variant="ghost"
              onClick={() =>
                navigate({
                  to: '/staff/$personId',
                  params: { personId: me.id },
                })
              }
            >
              My profile
            </Btn>
          </>
        }
      />

      <div className="flex flex-col max-[559px]:gap-4">
        <div className="max-[559px]:order-[-3]">
          <YourWish celebrations={yours} firstName={me.n.split(' ')[0] ?? me.n} />
        </div>

        <div className="max-[559px]:order-[-2]">
          <MyHero
            open={open}
            late={risky.length}
            shift={shift}
            mark={mark}
            rest={rest}
            local={!attendance.server}
            away={away}
            actions={
              open[0] || !attendance.server ? (
                <>
                  {open[0] ? (
                    <Btn variant="hero" onClick={() => navigate({ to: '/orders/$orderId', params: { orderId: open[0]?.o.id ?? '' } })}>
                      Open {open[0].o.id}
                    </Btn>
                  ) : null}
                  {attendance.server ? null : heroActions}
                </>
              ) : null
            }
          />
          {attendance.server ? <PunchStrip /> : null}
        </div>

        <div>
          <Kpis>
            <Kpi
              title="On your desk"
              icon="inbox"
              value={open.length}
              valueTone={open.length ? 'warn' : 'ok'}
              tone={open.length ? 'warn' : undefined}
              detail={open.length ? 'still to finish' : 'nothing outstanding'}
              hint="Your queue"
              onClick={() => focusSection('mwQueue')}
            />
            <Kpi
              title="Finished today"
              icon="check"
              value={wk.done}
              valueTone="ok"
              detail={wk.given ? `${wk.pct}% of the ${wk.given} stage${wk.given === 1 ? '' : 's'} given to you today` : 'nothing given to you today'}
              hint="What you finished"
              onClick={myDone}
            />
            <Kpi
              title="Running late"
              icon="alert"
              value={risky.length}
              valueTone={risky.length ? 'bad' : 'ok'}
              tone={risky.length ? 'bad' : undefined}
              detail="past an internal checkpoint"
              hint="Which ones, and by how much"
              onClick={myLate}
            />
            <Kpi
              title="Room left today"
              icon="target"
              value={away ? '—' : wk.room}
              detail={away ? 'you are on leave today' : `of a ${me.cap} target, after ${wk.carried} carried in and ${wk.given} given today`}
              hint="How the target is set"
              onClick={myCapacity}
            />
          </Kpis>
        </div>

        {risky.length ? (
          <Banner
            tone="danger"
            top={16}
            title={`${risky.length} of yours ${risky.length === 1 ? 'is' : 'are'} behind where they should be`}
          >
            They are marked “past your checkpoint” in the queue below.{' '}
            {risky.some((x) => x.p.doomed)
              ? 'One or more cannot be finished in time — tell whoever runs your department now, not at five o’clock.'
              : 'Still recoverable, but the slack is going.'}
          </Banner>
        ) : null}

        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 max-[559px]:contents min-[1500px]:grid-cols-[minmax(0,1fr)_340px]">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 max-[559px]:contents">
            <div className="max-[559px]:order-[-1]">
              <MyQueue open={open} done={wk.done} />
            </div>
            {wk.done ? <FinishedToday finished={finished} done={wk.done} /> : null}
            <YourUpdatesCard updates={myUpdates} onAdd={addUpdate} />
          </div>

          <aside className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-4 max-[559px]:contents min-[760px]:grid-cols-2 min-[1500px]:grid-cols-[minmax(0,1fr)]">
            <YourQualityCard
              showScores={showScores}
              pending={qcLog.isPending}
              rated={rated}
              qavg={qavg}
              rangeLabel={range.label}
              band={band}
              onAll={() =>
                navigate({
                  to: '/staff/$personId',
                  params: { personId: me.id },
                })
              }
            />
            <MonthCard me={me} server={attendance.server} />
            <LeaveCard me={me} server={leaveBook.server} />
            <WhereYouFitCard deps={me.dep} deptTotals={dwork} stages={wk.stages} />
            {theirs.length ? <TeamWishes celebrations={theirs} title="Around the team" /> : null}
          </aside>
        </div>
      </div>
    </>
  )
}
