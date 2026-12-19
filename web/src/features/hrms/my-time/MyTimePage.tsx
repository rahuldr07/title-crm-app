import { useSearch } from '@tanstack/react-router'
import { BestPerformer } from '@/shared/ui/BestPerformer'
import type { Leave } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { cancelRequest } from '@/domain/attendance/timeclock'
import { cancelOvertime } from '@/domain/payroll/overtime'
import { managerOf } from '@/domain/leave/leave'
import { shiftHours, shiftOf } from '@/domain/attendance/workingDay'
import { useVariant } from '@/shared/lib/appearance'
import { cancelLeave, useLeave, useLeaveTypes } from '@/domain/leave/leaveStore'
import { useLoans } from '@/domain/loans/loanStore'
import { useGo } from '@/shared/hooks/useGo'
import { useOpenFromSearch } from '@/shared/hooks/useOpenFromSearch'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { now } from '@/shared/lib/clock'
import { fmtDate, midnight, toIst } from '@/shared/lib/format'
import { Refusal } from '@/shared/lib/refusal'
import { Btn } from '@/shared/ui/Button'
import { useConfirm } from '@/shared/ui/Confirm'
import { Fault } from '@/shared/ui/Fault'
import { PageHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { Checkin } from '@/shared/ui/clock/Checkin'
import { useAskFor } from './AskFor'
import { SeedMonthLine } from './MonthLine'
import { MyRequests } from './MyRequests'
import { MyWeek } from './MyWeek'
import { ServerMyTime } from './ServerMyTime'
import { TimeSide } from './TimeSide'
import { leaveRequestId, seedRequests, type MyRequest } from './requestRows'
import { askKind } from './myTime'

export default function MyTimePage() {
  return useSession().account ? <ServerMyTime /> : <SeedMyTime />
}

function SeedMyTime() {
  const reference = useVariant() === 'reference'
  const { me } = useSession()
  const { toast } = useUi()
  const confirm = useConfirm()
  const go = useGo()
  const ask = useAskFor()
  const [fault, refuse] = useRefusal()
  const clock = useTimeclock()
  const leave = useLeave()
  const types = useLeaveTypes()
  const { loans } = useLoans()
  const { apply } = useSearch({ from: '/me/time' })
  const manager = managerOf(me)
  const shift = shiftOf(me)

  useOpenFromSearch(askKind(apply), apply, ask, () => go({ to: '/me/time', search: {}, replace: true }))

  const withdraw = (l: Leave) => {
    const type = types.find((t) => t.k === l.type)?.n ?? l.type
    confirm({
      intent: 'loss',
      title: 'Withdraw this leave?',
      body: `${l.days} day${l.days === 1 ? '' : 's'} of ${type} from ${fmtDate(l.from)}. The balance goes straight back. Whoever approved it is not told automatically, so it is worth a word if it was hard to arrange cover.`,
      confirm: 'Withdraw the leave',
      cancel: 'Keep it',
      onConfirm: () => {
        const refused = cancelLeave(me, l.id)
        if (refused) throw new Refusal(refused)
        toast({ title: 'Leave withdrawn', rec: `${type}, ${fmtDate(l.from)}`, text: 'The balance is back.' })
      },
    })
  }
  const open = new Map(leave.filter((l) => l.who === me.id && (l.st === 'pending' || l.st === 'approved') && l.from >= now()).map((l) => [leaveRequestId(l.id), l]))
  const cancel = (r: MyRequest) => {
    const [kind = '', id = ''] = r.id.split(':')
    const refused = kind === 'ot' ? cancelOvertime(me, id) : cancelRequest(me, kind === 'fix' ? 'fix' : 'swap', id)
    if (refuse(refused)) toast({ title: 'Request canceled', rec: `${r.kind}, ${r.fact}` })
  }
  const rows: MyRequest[] = seedRequests({ me, leave, types, corrections: clock.corrections, swaps: clock.swaps, overtime: clock.overtime, loans, decider: manager?.n ?? null }).map((r) => {
    const l = open.get(r.id)
    if (l) return { ...r, withdraw: () => withdraw(l) }
    return r.status.kind === 'r' && /^(fix|swap|ot):/.test(r.id) ? { ...r, withdraw: () => cancel(r) } : r
  })

  return (
    <>
      <PageHead
        title="My time"
        sub={reference ? 'Check in, request leave and track your attendance.' : `${shift.n}, ${shiftHours(shift)}${manager ? ` · ${manager.n} decides your requests` : ''}`}
        actions={<Btn onClick={() => ask()}>{reference ? '＋ New request' : 'Ask for…'}</Btn>}
      />
      <Fault text={fault} />
      <Checkin figures />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-(--stack) min-[1080px]:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
        <div className="min-w-0">
          <MyRequests rows={rows} reviewer={reference ? manager?.n : undefined} onAsk={(k) => ask(k)} />
          <SeedMonthLine me={me} />
          {reference ? null : <MyWeek me={me} today={midnight(toIst(now()))} />}
        </div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-(--stack)">
          <BestPerformer />
          <TimeSide me={me} />
        </div>
      </div>
    </>
  )
}
