import { whoName, findPerson } from '@/domain/people/roster'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import type { DataRow } from '@/shared/ui/DataTable'
import { LVSTATUS } from '@/data/hrms'
import { leaveSpan, managerOf } from '@/domain/leave/leave'
import { decidesOwn } from '@/domain/auth/permissions'
import { labelOf, midnight, r2 } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import type { Leave, LeaveType, Person } from '@/data/types'
import { Inline } from '@/shared/ui/Layout'
import { noticeText } from '@/shared/editors/requests/leaveText'
import { payMonthNote } from '@/domain/payroll/payruns'

export interface LeaveRowContext {
  mine: boolean
  staff: Person[]
  types: LeaveType[]
  meId: string
  canAssign: boolean
  stageName: (k: string) => string
  onDecide: (id: string, st: 'approved' | 'rejected') => void
  onCancel: (l: Leave) => void
}

function Notes({ l, stageName }: { l: Leave; stageName: (k: string) => string }) {
  const reach = (l.overBalance || l.type === 'lop') && (l.st === 'approved' || l.st === 'pending') ? payMonthNote(l.to) : null
  return (
    <>
      {l.clash ? (
        <>
          <div className="tf-cell-sub text-danger-text">
            {stageName(l.clash.dep)} down to {l.clash.left} of {l.clash.team}
            {l.clash.who.length ? ` · with ${l.clash.who.join(', ')}` : ''}
          </div>
          {l.clash.cover ? <div className="tf-cell-sub">They say: {l.clash.cover}</div> : null}
        </>
      ) : null}
      {l.shortNotice !== null && l.shortNotice !== undefined ? (
        <div className="tf-cell-sub text-warning-text">
          {noticeText(l.shortNotice)}
        </div>
      ) : null}
      {l.overBalance ? <div className="tf-cell-sub text-warning-text">{r2(l.overBalance)} beyond balance, unpaid</div> : null}
      {reach ? <div className="tf-cell-sub">{reach}.</div> : null}
    </>
  )
}

function Withdraw({ l, x }: { l: Leave; x: LeaveRowContext }) {
  return (
    <Btn variant="outline" onClick={() => x.onCancel(l)}>
      Withdraw
    </Btn>
  )
}

function Decision({ l, x }: { l: Leave; x: LeaveRowContext }) {
  const status = labelOf(LVSTATUS, l.st)
  const withdrawable = l.who === x.meId && (l.st === 'pending' || (l.st === 'approved' && l.from > now()))
  const started = l.who === x.meId && l.st === 'approved' && l.from <= now() && l.to >= midnight(now())
  if (started)
    return (
      <Btn variant="outline" disabled why="It has started. Back early? Raise an attendance correction for the days you worked (My attendance › Correct a day).">
        Withdraw
      </Btn>
    )
  if (x.mine) return withdrawable ? <Withdraw l={l} x={x} /> : l.by ? <div className="text-13">Decided by {l.by}</div> : null
  if (l.st === 'pending' && x.canAssign && !decidesOwn([l.who], x.meId)) {
    const approver = managerOf(findPerson(x.staff, l.who))
    return (
      <div className="grid gap-1">
        <span className="flex flex-wrap gap-1.5 items-center">
          <Btn variant="outline" onClick={() => x.onDecide(l.id, 'rejected')}>
            Decline
          </Btn>
          <Btn onClick={() => x.onDecide(l.id, 'approved')}>Approve</Btn>
        </span>
        {approver && approver.id !== x.meId ? <span className="tf-cell-sub">{approver.n} usually approves</span> : null}
      </div>
    )
  }
  return (
    <span className="flex flex-wrap gap-1.5 items-center">
      <Chip kind={status[1]}>{l.st === 'pending' ? 'Awaiting approval' : status[0]}</Chip>
      {withdrawable ? <Withdraw l={l} x={x} /> : l.by ? <span className="tf-cell-sub">{l.by}</span> : null}
    </span>
  )
}

export function leaveRow(l: Leave, x: LeaveRowContext): DataRow {
  const t = x.types.find((y) => y.k === l.type)
  const type = t ? { v: t.n, chip: t.c } : { v: l.type, chip: 'n' as const }
  const status = labelOf(LVSTATUS, l.st)
  const notes = <Notes l={l} stageName={x.stageName} />
  const decision = { raw: <Decision l={l} x={x} />, sort: status[0] }
  return {
    id: l.id,
    c: x.mine
      ? [
          type,
          { v: leaveSpan(l), small: true, sort: +l.from },
          { v: l.reason, small: true },
          { v: l.days, mono: true },
          {
            raw: (
              <>
                <Chip kind={status[1]}>{status[0]}</Chip>
                {notes}
              </>
            ),
            sort: status[0],
          },
          decision,
        ]
      : [
          {
            raw: (
              <Inline gap={8}>
                <Avatar name={whoName(l.who)} />
                <span className="font-semibold">{whoName(l.who)}</span>
              </Inline>
            ),
            sort: whoName(l.who),
          },
          type,
          { v: leaveSpan(l), small: true, sort: +l.from },
          { v: l.days, mono: true },
          {
            raw: (
              <>
                <div className="text-13">{l.reason}</div>
                {notes}
              </>
            ),
            sort: l.reason,
          },
          decision,
        ],
  }
}
