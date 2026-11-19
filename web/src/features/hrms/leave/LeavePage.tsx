import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Refusal } from '@/shared/lib/refusal'
import { useEffect, useRef } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useStageName } from '@/domain/company/naming'
import { useGo } from '@/shared/hooks/useGo'
import { Btn, Pill } from '@/shared/ui/Button'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { cancelLeave, decideLeave, useLeave, useLeavePolicy, useLeaveTypes } from '@/domain/leave/leaveStore'
import { useLeaveBalance } from '@/domain/leave/balance'
import { approvesFor, leaveCheck, managerOf } from '@/domain/leave/leave'
import { decidesOwn } from '@/domain/auth/permissions'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { CorrectionForm } from '@/shared/ui/clock/RequestForms'
import { fmtDate } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { LeaveForm } from '@/shared/editors/requests/LeaveForm'
import { LeaveAlerts } from './LeaveAlerts'
import { LeavePolicy } from './LeavePolicy'
import { leaveRow } from './LeaveRow'
import { LeaveTypesCard } from './LeaveTypesCard'
import { balanceLine, hasQuota } from '@/shared/editors/requests/leaveText'
import { useSelectedInView } from '@/shared/hooks/useSelectedInView'
import type { Leave } from '@/data/types'
import { whoName, useStaff } from '@/domain/people/roster'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { ServerLeave } from './ServerLeave'
import { FilterBar } from '@/shared/ui/FilterBar'

type View = 'Requests' | 'Policy'

const VIEWS: View[] = ['Requests', 'Policy']

const FILTERS: [string, string][] = [
  ['pending', 'Waiting'],
  ['approved', 'Approved'],
  ['rejected', 'Declined'],
  ['all', 'All'],
]

function LeaveScreen() {
  const staff = useStaff()
  const stageName = useStageName()
  const navigate = useGo()
  const { me, can } = useSession()
  const { toast, openModal, closeModal } = useUi()
  const ask = useConfirm()

  const requests = useLeave()
  const types = useLeaveTypes()
  const policy = useLeavePolicy()
  const { tab: tabParam, pill, apply: applyParam } = useSearch({ from: '/me/time' })
  const sub: View = can('people') && tabParam === 'Policy' ? 'Policy' : 'Requests'
  const mine = !can('leave.view')
  const fallback = mine ? 'all' : 'pending'
  const filter = FILTERS.some(([k]) => k === pill) ? (pill ?? fallback) : fallback
  const go = (view: View, f: string) =>
    navigate({ to: '/me/time', search: { part: 'leave', ...(view === 'Requests' ? {} : { tab: view }), ...(f === fallback ? {} : { pill: f }) }, replace: true })
  const setSub = (v: View) => go(v, filter)
  const setFilter = (f: string) => go(sub, f)

  const scope = mine ? requests.filter((l) => l.who === me.id) : requests
  const strip = useSelectedInView<HTMLDivElement>(filter)
  const rows = filter === 'all' ? scope : scope.filter((l) => l.st === filter)

  const balance = useLeaveBalance(me.id)
  const mineOnly = requests.filter((l) => l.who === me.id)
  const manager = managerOf(me)
  const reportsToMe = approvesFor(me.id)
  const waitingOnMe = requests.filter((l) => l.st === 'pending' && reportsToMe.some((x) => x.id === l.who))
  const pendingAll = requests.filter((l) => l.st === 'pending')

  const [fault, refuse] = useRefusal()
  const attendance = useAttendanceBook()

  const mayApprove = can('leave.approve') ? pendingAll.filter((l) => !l.clash && !decidesOwn([l.who], me.id)) : []
  const approveAll = () =>
    ask({
      intent: 'check',
      title: `Approve ${mayApprove.length} leave requests?`,
      body: `${mayApprove.map((l) => whoName(l.who)).join(', ')}. Requests that would leave a department below cover are left for you to decide one by one.`,
      confirm: `Approve ${mayApprove.length}`,
      cancel: 'Cancel',
      onConfirm: () => {
        const refused = mayApprove.map((l) => decideLeave(me, l.id, 'approved')).find((x) => x)
        if (refused) throw new Refusal(refused)
        toast({ title: `${mayApprove.length} leave requests approved` })
      },
    })

  const decide = (id: string, st: 'approved' | 'rejected') => {
    const l = requests.find((x) => x.id === id)
    if (!l) return
    if (refuse(decideLeave(me, id, st))) toast({ title: st === 'approved' ? 'Leave approved' : 'Leave declined', rec: whoName(l.who) })
  }

  const cancel = (l: Leave) => {
    const started = l.from < now()
    const type = types.find((t) => t.k === l.type)
    if (!started) {
      ask({
        intent: 'loss',
        title: 'Cancel this leave?',
        body: `${l.days} day${l.days === 1 ? '' : 's'} of ${type?.n ?? l.type} from ${fmtDate(l.from)}. The balance goes straight back. Whoever approved it is not told automatically, so it is worth a word if it was hard to arrange cover.`,
        confirm: 'Cancel the leave',
        cancel: 'Keep it',
        onConfirm: () => {
          const refused = cancelLeave(me, l.id)
          if (refused) throw new Refusal(refused)
          toast({ title: 'Leave canceled', rec: `${type?.n ?? l.type}, ${fmtDate(l.from)}`, text: 'The balance is back.' })
        },
      })
      return
    }
    openModal({
      title: 'That leave has already started',
      body: (
        <>
          <Note size="body">
            It began on {fmtDate(l.from)}. Canceling it now would rewrite attendance that has already
            been counted, and possibly a payslip that has already gone out.
          </Note>
          <Note>
            {can('attendance.view') || attendance.server
              ? 'Raise it as an attendance correction instead, so the change is recorded rather than silently applied.'
              : `Ask ${manager?.n ?? 'your manager'} to correct the day on Attendance, so the change is recorded rather than silently applied.`}
          </Note>
        </>
      ),
      footer: (
        <>
          <Btn variant="outline" onClick={closeModal}>
            Close
          </Btn>
          {can('attendance.view') ? (
            <Btn
              onClick={() => {
                closeModal()
                navigate({ to: '/time' })
              }}
            >
              Open Attendance
            </Btn>
          ) : attendance.server ? (
            <Btn
              onClick={() =>
                openModal({
                  title: 'Correct a day',
                  body: (
                    <CorrectionForm
                      onDone={(text) => {
                        closeModal()
                        toast({ title: text })
                      }}
                      onCancel={closeModal}
                    />
                  ),
                })
              }
            >
              Correct a day
            </Btn>
          ) : null}
        </>
      ),
    })
  }

  const apply = () =>
    openModal({
      title: 'Apply for leave',
      body: (
        <LeaveForm
          personId={me.id}
          onSent={(spec) => {
            closeModal()
            toast(spec)
          }}
          onCancel={closeModal}
        />
      ),
    })

  const opened = useRef(false)
  useEffect(() => {
    if (applyParam !== 'leave' || opened.current) return
    opened.current = true
    apply()
    navigate({ to: '/me/time', search: { part: 'leave', ...(tabParam ? { tab: tabParam } : {}), ...(pill ? { pill } : {}) }, replace: true })
  })

  const risky = requests.filter((l) => l.st === 'pending' && l.clash)
  const approvedSoon = requests.filter((l) => l.st === 'approved' && l.from > now())
    .map((l) => ({ l, c: leaveCheck(l.who, l.type, l.days, l.from, l.to).cover }))
    .filter((x) => x.c && x.c.left < policy.minCover)

  const balances = (strip: boolean) => (
    <Kpis strip={strip}>
      {types.filter(hasQuota).map((t) => {
        const b = balance[t.k]
        if (!b) return null
        return (
          <Kpi
            key={t.k}
            title={t.n}
            value={b.left}
            valueTone={b.left ? undefined : 'warn'}
            detail={balanceLine(b, t, mineOnly, now())}
          />
        )
      })}
    </Kpis>
  )

  const requestsView = (
    <>
      <LeaveAlerts
        mine={mine}
        risky={risky}
        approvedSoon={approvedSoon}
        waitingOnMe={waitingOnMe}
        others={pendingAll.length - waitingOnMe.length}
        onPolicy={() => setSub('Policy')}
      />

      <div ref={strip}>
        <FilterBar className="mt-4" compact views={<>
          {FILTERS.map(([key, label]) => (
            <Pill
              key={key}
              on={filter === key}
              count={key === 'all' ? scope.length : scope.filter((l) => l.st === key).length}
              onClick={() => setFilter(key)}
            >
              {label}
            </Pill>
          ))}
        </>} />
      </div>

      <DataTable
        noun="requests"
        min={900}
        mobile="cards"
        cols={[
          { l: mine ? 'Type' : 'Who', w: 170, f: 0, card: 'primary' },
          { l: mine ? 'Dates' : 'Type', w: mine ? 200 : 140, f: 0, card: 'secondary' },
          { l: mine ? 'Reason' : 'Dates', w: 190, f: 0, card: mine ? 'hide' : 'secondary' },
          { l: 'Days', w: 70, f: 0, card: 'secondary', num: true },
          { l: mine ? 'Status' : 'Reason', card: mine ? 'secondary' : 'hide' },
          { l: mine ? 'Action' : 'Decision', w: 230, f: 0, pin: 'end' },
        ]}
        rows={rows.map((l) =>
          leaveRow(l, {
            mine,
            staff,
            types,
            meId: me.id,
            canAssign: can('leave.approve'),
            stageName,
            onDecide: decide,
            onCancel: cancel,
          }),
        )}
        emptyText={
          filter === 'all'
            ? 'No leave has been asked for yet. Apply for leave starts a request, and it appears here.'
            : `No request is ${FILTERS.find(([k]) => k === filter)?.[1].toLowerCase() ?? 'in this state'} right now. Choose All to see every request.`
        }
      />

      {mine ? null : (
        <>
          <SectionHead>Your own balance</SectionHead>
          {balances(false)}
        </>
      )}
      {can('people') ? null : <LeaveTypesCard />}
    </>
  )

  return (
    <>
      <PageHead
        band
        title="Leave"
        sub={
          sub === 'Policy'
            ? `${types.length} types`
            : mine
              ? manager
                ? `Your requests and balances · approved by ${manager.n}`
                : 'Your requests and balances'
              : `${pendingAll.length} waiting${waitingOnMe.length ? ` · ${waitingOnMe.length} from people who report to you` : ''}`
        }
        actions={
          <>
            {sub === 'Requests' && mayApprove.length > 1 && filter === 'pending' ? (
              <Btn variant="outline" onClick={approveAll}>
                Approve {mayApprove.length} without a cover clash
              </Btn>
            ) : null}
            <Btn variant="outline" onClick={() => navigate({ to: '/me/time', search: { part: 'calendar' } })}>
              Leave calendar
            </Btn>
            <Btn onClick={apply}>Apply for leave</Btn>
          </>
        }
        figures={mine && sub === 'Requests' ? balances(true) : undefined}
        tabs={can('people') ? <Tabs id="leave" tabs={VIEWS} value={sub} onChange={setSub} /> : undefined}
      />
      <Fault text={fault} />
      {can('people') ? <TabPanel id="leave" index={VIEWS.indexOf(sub)}>{sub === 'Policy' ? <LeavePolicy /> : requestsView}</TabPanel> : requestsView}
    </>
  )
}

export default function LeaveRoute() {
  const book = useLeaveBook()
  return <ServerScreen title="Leave" needs={['leave.request']} connected={book.server} server={<ServerLeave />} seed={<LeaveScreen />} />
}
