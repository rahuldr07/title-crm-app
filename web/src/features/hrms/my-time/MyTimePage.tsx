import { useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import type { Leave } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { clockNow, hm, restCheck, shiftHours, shiftOf } from '@/domain/attendance/workingDay'
import { leaveToday } from '@/domain/attendance/roster'
import { managerOf } from '@/domain/leave/leave'
import { cancelLeave, useLeave, useLeaveTypes } from '@/domain/leave/leaveStore'
import { useLoans } from '@/domain/loans/loanStore'
import { useGo } from '@/shared/hooks/useGo'
import { useOpenFromSearch } from '@/shared/hooks/useOpenFromSearch'
import { blockedBy } from '@/shared/lib/buttonProps'
import { now } from '@/shared/lib/clock'
import { fmtDate, toIst } from '@/shared/lib/format'
import { Refusal } from '@/shared/lib/refusal'
import { Btn } from '@/shared/ui/Button'
import { useConfirm } from '@/shared/ui/Confirm'
import { PageHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { PunchClock } from '@/shared/ui/clock/PunchClock'
import { PlacePick, PlaceSwitch } from '@/shared/ui/clock/PlacePick'
import { placeName, type Place } from '@/domain/attendance/place'
import { useAskFor } from './AskFor'
import { MonthCard } from './MonthCard'
import { MyRequests } from './MyRequests'
import { ServerMyTime } from './ServerMyTime'
import { TimeSide } from './TimeSide'
import { leaveRequestId, seedRequests, type MyRequest } from './requestRows'
import { askKind, punchView } from './myTime'

export default function MyTimePage() {
  return useSession().account ? <ServerMyTime /> : <SeedMyTime />
}

function SeedMyTime() {
  const { me } = useSession()
  const { toast } = useUi()
  const confirm = useConfirm()
  const go = useGo()
  const ask = useAskFor()
  const clock = useTimeclock()
  const leave = useLeave()
  const types = useLeaveTypes()
  const { loans } = useLoans()
  const { apply } = useSearch({ from: '/me/time' })
  const shift = shiftOf(me)
  const manager = managerOf(me)
  const mark = clock.markOf(me.id)
  const away = leaveToday(leave, types, me.id, now())
  const placed = clock.placeToday(me.id)
  const [pick, setPick] = useState<Place | null>(null)
  const chosen = pick ?? clock.lastPlace[me.id] ?? 'office'
  const punch = punchView(mark, !!away, clockNow(), placed)
  const rest = restCheck(mark, clockNow())

  const switchTo = (to: Place) => {
    const blocked = clock.setPlace(me.id, to)
    toast(blocked ? { title: blocked } : { title: `Working from ${placeName(to).toLowerCase()}`, text: 'Marked for today.' })
  }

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
  const rows: MyRequest[] = seedRequests({ me, leave, types, corrections: clock.corrections, swaps: clock.swaps, overtime: clock.overtime, loans, decider: manager?.n ?? null }).map((r) => {
    const l = open.get(r.id)
    return l ? { ...r, withdraw: () => withdraw(l) } : r
  })

  return (
    <>
      <PageHead
        title="My time"
        sub={`${shift.n}, ${shiftHours(shift)}${manager ? ` · ${manager.n} decides your requests` : ''}`}
        actions={<Btn onClick={() => ask()}>Ask for…</Btn>}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-(--stack) min-[1080px]:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
        <div className="min-w-0">
          <PunchClock
            status={punch.status}
            shift={`Today, ${fmtDate(toIst(now()))}`}
            figure={hm(punch.worked)}
            unit="worked today"
            zone="IST"
            facts={punch.facts}
            actions={
              !mark ? (
                <>
                  <PlacePick value={chosen} onChange={setPick} />
                  <Btn variant="secondary" {...blockedBy(away && 'You are on approved leave today, so there is nothing to check in to.')} onClick={() => clock.checkIn(me.id, chosen, (text) => toast({ title: 'Checked in', text }))}>
                    Check in
                  </Btn>
                </>
              ) : mark.out ? (
                <PlaceSwitch place={placed ?? 'office'} onSwitch={switchTo} />
              ) : punch.onBreak ? (
                <Btn variant="secondary" onClick={() => toast({ title: 'Break ended', text: clock.breakEnd(me.id) })}>
                  End break
                </Btn>
              ) : (
                <>
                  <PlaceSwitch place={placed ?? 'office'} onSwitch={switchTo} />
                  <Btn variant="outline" onClick={() => toast({ title: 'Break started', text: clock.breakStart(me.id) })}>
                    Start break
                  </Btn>
                  <Btn variant="secondary" onClick={() => clock.checkOut(me.id, (text) => toast({ title: 'Checked out', text }))}>
                    Check out
                  </Btn>
                </>
              )
            }
          >
            {away || (rest && !rest.ok) ? (
              <div className="grid gap-1 text-13">
                {away ? <p>{away}.</p> : null}
                {rest && !rest.ok ? <p>{rest.msg}</p> : null}
              </div>
            ) : null}
          </PunchClock>
          <MyRequests rows={rows} />
          <MonthCard me={me} onCorrect={(day) => ask('fix', day)} />
        </div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-(--stack)">
          <TimeSide me={me} />
        </div>
      </div>
    </>
  )
}
