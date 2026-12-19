import { useSearch } from '@tanstack/react-router'
import { BestPerformer } from '@/shared/ui/BestPerformer'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { swapsToAnswer, unreadNames as attendanceUnread } from '@/domain/attendance/attendance.map'
import { useAttendanceWrites, useAttendanceWritesPending } from '@/domain/attendance/useAttendanceServer'
import type { WireRequest } from '@/domain/leave/leave.api'
import { daysText, mayCancel, spanText, unreadNames as leaveUnread } from '@/domain/leave/leave.map'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeaveWrites } from '@/domain/leave/useLeaveServer'
import { useLoansBook } from '@/domain/loans/loansBook'
import { useGo } from '@/shared/hooks/useGo'
import { useOpenFromSearch } from '@/shared/hooks/useOpenFromSearch'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { wallNow } from '@/shared/lib/clock'
import { dayLabel, istDay, zoneLabel } from '@/shared/lib/ist'
import { useVariant } from '@/shared/lib/appearance'
import { Refusal } from '@/shared/lib/refusal'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { useConfirm } from '@/shared/ui/Confirm'
import { Fault } from '@/shared/ui/Fault'
import { PageHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { Checkin } from '@/shared/ui/clock/Checkin'
import { MyRequests } from './MyRequests'
import { ServerLeaveLeft } from './ServerLeaveLeft'
import { ServerMonthLine } from './MonthLine'
import { useServerAskFor } from './ServerAskFor'
import type { MyRequest } from './requestRows'
import { askKind } from './myTime'
import { serverRequests } from './serverRequests'

export function ServerMyTime() {
  const reference = useVariant() === 'reference'
  const attendance = useAttendanceBook()
  const leave = useLeaveBook()
  const loans = useLoansBook()
  const writes = useAttendanceWrites()
  const busy = useAttendanceWritesPending()
  const leaveWrites = useLeaveWrites()
  const { toast } = useUi()
  const confirm = useConfirm()
  const go = useGo()
  const ask = useServerAskFor()
  const [fault, refuse] = useRefusal()
  const { apply } = useSearch({ from: '/me/time' })
  const mineId = leave.balances?.staff_member_id ?? attendance.today?.day.staff_member_id
  const unread = [attendanceUnread(attendance.unread), leaveUnread(leave.unread)].filter(Boolean).join(', ')
  const noRecord = attendance.noRecord || leave.noRecord
  const shift = attendance.shifts.find((s) => s.id === attendance.today?.day.shift_id)

  useOpenFromSearch(askKind(apply), apply, ask, () => go({ to: '/me/time', search: {}, replace: true }))

  const answer = (id: string, agree: boolean, rec: string) =>
    void writes.answerSwap(id, agree).then((o) => {
      if (refuse(o.error)) toast({ title: agree ? 'You agreed to cover' : 'You declined to cover', rec })
    })

  const withdraw = (r: WireRequest) => {
    const { started } = mayCancel(r, istDay(wallNow()))
    confirm({
      intent: 'loss',
      title: started ? 'That leave has already started' : 'Cancel this request?',
      body: `${daysText(r.days)} day${Number(r.days) === 1 ? '' : 's'} of ${r.type_name}, ${spanText(r)}. ${started ? 'The server decides whether a leave that has begun can still be cancelled, and says why if not.' : 'Any balance held for it goes straight back.'}`,
      confirm: 'Cancel the request',
      cancel: 'Keep it',
      onConfirm: async () => {
        const o = await leaveWrites.cancel(r.id)
        if (o.error) throw new Refusal(o.error)
        toast({ title: 'Request canceled', rec: r.full_name, text: 'Any balance held for it is back.' })
      },
    })
  }

  const rows: MyRequest[] = serverRequests({
    mineId,
    leave: leave.requests,
    compOffs: leave.compOffs,
    corrections: attendance.corrections,
    overtime: attendance.overtime,
    swaps: attendance.swaps,
    loans: loans.loans,
  }).map(({ leave: l, ...r }) => (l && mayCancel(l, istDay(wallNow())).ok ? { ...r, withdraw: () => withdraw(l) } : r))

  return (
    <>
      <PageHead
        title="My time"
        sub={reference ? 'Check in, request leave and track your attendance.' : shift ? `${shift.name}, ${shift.starts_at}–${shift.ends_at} ${zoneLabel()}` : 'No shift on your roster today'}
        actions={<Btn onClick={() => ask()}>{reference ? '＋ New request' : 'Ask for…'}</Btn>}
      />
      {noRecord ? (
        <Banner tone="warning" title="Your account has no staff record">
          Balances and requests belong to a staff record. A company admin can link one under People, on the person’s page. You can still decide others’ requests.
        </Banner>
      ) : null}
      {unread ? (
        <Banner tone="danger" title="Part of your time could not be read from the server">
          Could not read: {unread}. Reload to try again. Changes to those parts are off until they load.
        </Banner>
      ) : null}
      <Fault text={fault} />
      {swapsToAnswer(attendance.swaps, mineId).map((s) => (
        <Banner
          key={s.id}
          title={`${s.requester_name} asks you to take ${dayLabel(s.work_on)}`}
          action={
            <span className="flex gap-2">
              <Btn size="sm" variant="outline" busy={busy} onClick={() => answer(s.id, false, s.requester_name)}>
                Decline
              </Btn>
              <Btn size="sm" busy={busy} onClick={() => answer(s.id, true, s.requester_name)}>
                Agree
              </Btn>
            </span>
          }
        >
          {s.reason}
        </Banner>
      ))}
      <Checkin figures />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-(--stack) min-[1080px]:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
        <div className="min-w-0">
          <MyRequests rows={rows} />
          <ServerMonthLine />
        </div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-(--stack)">
          <BestPerformer />
          <ServerLeaveLeft />
        </div>
      </div>
    </>
  )
}
