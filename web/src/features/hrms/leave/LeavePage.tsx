import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Refusal } from '@/shared/lib/refusal'
import { useSearch } from '@tanstack/react-router'
import { useStageName } from '@/domain/company/naming'
import { useGo } from '@/shared/hooks/useGo'
import { Btn, Pill } from '@/shared/ui/Button'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead } from '@/shared/ui/PageHead'
import { Tabs } from '@/shared/ui/Tabs'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { cancelLeave, decideLeave, useLeave, useLeavePolicy, useLeaveTypes } from '@/domain/leave/leaveStore'
import { useLeaveBalance } from '@/domain/leave/balance'
import { approvesFor, leaveCheck, managerOf } from '@/domain/leave/leave'
import { fmtDate } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { LeaveForm } from '@/features/hrms/leave/forms/LeaveForm'
import { LeaveAlerts } from './LeaveAlerts'
import { LeavePolicy } from './LeavePolicy'
import { leaveRow } from './LeaveRow'
import { LeaveTypesCard } from './LeaveTypesCard'
import type { Leave } from '@/data/types'
import { whoName, useStaff } from '@/domain/people/roster'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { ServerLeave } from './ServerLeave'
import { FilterBar } from '@/shared/ui/FilterBar'

type View = 'Requests' | 'Policy'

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
  const { tab: tabParam, pill } = useSearch({ from: '/leave' })
  const sub: View = can('people') && tabParam === 'Policy' ? 'Policy' : 'Requests'
  const filter = FILTERS.some(([k]) => k === pill) ? (pill ?? 'pending') : 'pending'
  const go = (view: View, f: string) =>
    navigate({ to: '/leave', search: { ...(view === 'Requests' ? {} : { tab: view }), ...(f === 'pending' ? {} : { pill: f }) }, replace: true })
  const setSub = (v: View) => go(v, filter)
  const setFilter = (f: string) => go(sub, f)

  const mine = !can('all')
  const scope = mine ? requests.filter((l) => l.who === me.id) : requests
  const rows = filter === 'all' ? scope : scope.filter((l) => l.st === filter)

  const balance = useLeaveBalance(me.id)
  const manager = managerOf(me)
  const reportsToMe = approvesFor(me.id)
  const waitingOnMe = requests.filter((l) => l.st === 'pending' && reportsToMe.some((x) => x.id === l.who))
  const pendingAll = requests.filter((l) => l.st === 'pending')

  const [fault, refuse] = useRefusal()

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
          <Note plain size="body">
            It began on {fmtDate(l.from)}. Canceling it now would rewrite attendance that has already
            been counted, and possibly a payslip that has already gone out.
          </Note>
          <Note>
            Raise it as an attendance correction instead, so the change is recorded rather than silently
            applied.
          </Note>
        </>
      ),
      footer: (
        <>
          <Btn variant="outline" onClick={closeModal}>
            Close
          </Btn>
          <Btn
            onClick={() => {
              closeModal()
              navigate({ to: '/attend' })
            }}
          >
            Attendance
          </Btn>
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

  const risky = requests.filter((l) => l.st === 'pending' && l.clash)
  const approvedSoon = requests.filter((l) => l.st === 'approved' && l.from > now())
    .map((l) => ({ l, c: leaveCheck(l.who, l.type, l.days, l.from, l.to).cover }))
    .filter((x) => x.c && x.c.left < policy.minCover)

  const requestsView = (
    <>
      <Kpis>
        {types.filter((t) => t.annual > 0 || t.k === 'co').map((t) => {
          const b = balance[t.k]
          if (!b) return null
          return (
            <Kpi
              key={t.k}
              title={t.n}
              value={b.left}
              valueTone={b.left ? undefined : 'warn'}
              detail={`${b.taken} taken${b.pending ? ` · ${b.pending} pending` : ''}${t.annual ? ` of ${b.earned} earned` : ''}`}
            />
          )
        })}
      </Kpis>
      <Note top={10}>
        Balances are earned minus taken, computed from the requests below — not a number anyone typed
        in. {mine ? '' : 'Shown for you; open a person to see theirs.'}
      </Note>

      <LeaveAlerts
        mine={mine}
        risky={risky}
        approvedSoon={approvedSoon}
        waitingOnMe={waitingOnMe}
        reportsToMe={reportsToMe}
        onPolicy={() => setSub('Policy')}
      />

      <FilterBar className="mt-4" facets={<>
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

      <DataTable
        noun="requests"
        min={900}
        cols={[
          { l: mine ? 'Type' : 'Who', w: 170, f: 0 },
          { l: mine ? 'Dates' : 'Type', w: 140, f: 0 },
          { l: mine ? 'Reason' : 'Dates', w: 190, f: 0 },
          { l: 'Days', w: 70, f: 0 },
          { l: mine ? 'Status' : 'Reason' },
          { l: 'Decision', w: 210, f: 0 },
        ]}
        rows={rows.map((l) =>
          leaveRow(l, {
            mine,
            staff,
            types,
            meId: me.id,
            canAssign: can('assign'),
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

      <LeaveTypesCard />
    </>
  )

  return (
    <>
      <PageHead
        title="Leave"
        sub={
          sub === 'Policy'
            ? `The rules every request is judged against · ${types.length} types`
            : mine
              ? manager
                ? `Your requests and balances · approved by ${manager.n}`
                : 'Your requests and balances'
              : `${waitingOnMe.length} waiting on you · ${pendingAll.length} across the company`
        }
        actions={
          <>
            <Btn variant="outline" onClick={() => navigate({ to: '/leave/calendar' })}>
              Leave calendar
            </Btn>
            <Btn onClick={apply}>Apply for leave</Btn>
          </>
        }
      />
      <Fault text={fault} />
      {can('people') ? (
        <Tabs tabs={['Requests', 'Policy'] as View[]} value={sub} onChange={setSub}>
          {sub === 'Policy' ? <LeavePolicy /> : requestsView}
        </Tabs>
      ) : (
        requestsView
      )}
    </>
  )
}

export default function LeaveRoute() {
  const book = useLeaveBook()
  return <ServerScreen title="Leave" needs={['leave.request']} connected={book.server} server={<ServerLeave />} seed={<LeaveScreen />} />
}
