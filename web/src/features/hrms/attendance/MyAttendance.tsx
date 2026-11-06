import { useState } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { managerOf } from '@/domain/leave/leave'
import { PAYMONTHS } from '@/data/hrms'
import { LATEST_PAY_MONTH, attendanceOf, runIn, useRuns } from '@/domain/payroll/payruns'
import { useLeave } from '@/domain/leave/leaveStore'
import { useSelectedInView } from '@/shared/hooks/useSelectedInView'
import { shiftHours, shiftOf } from '@/domain/attendance/workingDay'
import { whoName } from '@/domain/people/roster'
import { fmtDate, fmtUsDate, midnight, toIst } from '@/shared/lib/format'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Btn, Pill } from '@/shared/ui/Button'
import { FilterBar } from '@/shared/ui/FilterBar'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { now } from '@/shared/lib/clock'
import { requestCorrection } from '@/domain/attendance/timeclock'
import { CorrectionForm } from './forms/CorrectionForm'
import { MyWeek } from './MyWeek'
import { monthNote } from './attendance'

const ST = { pending: ['Waiting', 'r'], approved: ['Approved', 'v'], rejected: ['Declined', 'n'] } as const

export function MyAttendance() {
  const { me } = useSession()
  const clock = useTimeclock()
  const [month, setMonth] = useState(LATEST_PAY_MONTH)
  useLeave()
  const day = attendanceOf(month, me)
  const strip = useSelectedInView<HTMLDivElement>(month)
  const runs = useRuns()
  const late = clock.late.filter((x) => x.who === me.id)
  const sh = shiftOf(me)
  const manager = managerOf(me)
  const { openModal, closeModal, toast } = useUi()
  const correct = (day: Date) =>
    openModal({
      title: 'Correct a day',
      body: (
        <CorrectionForm
          day={day}
          decider={manager?.n ?? null}
          onCancel={closeModal}
          onSubmit={(d, ask) => {
            const refused = requestCorrection(me, me.id, d, ask)
            if (refused) return refused
            closeModal()
            toast({ title: 'Correction sent', rec: d, ...(manager ? { text: `${manager.n} decides it.` } : {}) })
            return null
          }}
        />
      ),
    })
  const asks = [
    ...clock.corrections.filter((r) => r.who === me.id).map((r) => ({ id: r.id, what: 'Correction', d: fmtDate(r.d), detail: `${r.was} → ${r.ask}`, st: r.st, at: +r.d })),
    ...clock.swaps.filter((x) => x.from === me.id).map((x) => ({ id: x.id, what: 'Shift swap', d: fmtUsDate(x.d), detail: `${whoName(x.to)} takes it · ${x.why}`, st: x.st, at: 0 })),
  ]

  return (
    <>
      <PageHead
        title="My attendance"
        sub={`${sh.n} · ${shiftHours(sh)}${manager ? ` · ${manager.n} decides your requests` : ''}`}
        actions={<Btn onClick={() => correct(now())}>Correct a day</Btn>}
      />
      <MyWeek me={me} today={midnight(toIst(now()))} />
      <div ref={strip}>
        <FilterBar label="Month" compact views={<>
          {PAYMONTHS.map((m) => (
            <Pill key={m} on={month === m} onClick={() => setMonth(m)}>
              {m}
            </Pill>
          ))}
        </>} />
      </div>
      <Kpis>
        <Kpi title="Days worked" value={day?.present ?? 0} detail={`of ${day?.working ?? 0} working days`} />
        <Kpi title="Paid leave" value={day?.paidLeave ?? 0} detail="taken from your balance" />
        <Kpi title="Unpaid days" value={day?.lop ?? 0} valueTone={day?.lop ? 'warn' : undefined} detail={day?.lop ? 'deducted on the payslip' : 'none this month'} />
        <Kpi title="Late marks" value={late.filter((x) => !x.waived).length} detail="last 30 days" />
      </Kpis>
      <Note top={10}>{monthNote(month, runIn(runs, month).state)}</Note>

      <SectionHead>Late marks</SectionHead>
      <DataTable
        noun="late marks"
        mobile="cards"
        cols={[
          { l: 'Date', w: 120, f: 0, card: 'primary' },
          { l: 'Due in (IST)', w: 120, f: 0, card: 'secondary' },
          { l: 'Punched (IST)', w: 120, f: 0, card: 'secondary' },
          { l: 'Late by', w: 90, f: 0, num: true, card: 'secondary' },
          { l: 'Reason' },
          { l: '', w: 110, f: 0, pin: 'end', sort: false },
        ]}
        rows={late.map((x) => ({
          id: x.id,
          c: [
            { v: fmtDate(x.d), mono: true, sort: +x.d },
            { v: x.due, mono: true },
            { v: x.at, mono: true },
            { v: `${x.mins}m`, mono: true, sort: x.mins },
            { v: x.waived ? `Waived · ${x.why ?? 'no reason given'}` : (x.why ?? 'no reason given'), small: true },
            { raw: <Btn variant="outline" size="sm" onClick={() => correct(x.d)} aria-label={`Correct ${fmtDate(x.d)}`}>Correct</Btn> },
          ],
        }))}
        emptyText="No late marks in the last 30 days. A punch after your shift start and its grace shows up here."
      />

      <SectionHead>Your requests</SectionHead>
      <DataTable
        noun="requests"
        mobile="cards"
        cols={[
          { l: 'What', w: 130, f: 0, card: 'primary' },
          { l: 'Day', w: 120, f: 0, card: 'secondary' },
          { l: 'Detail', card: 'secondary' },
          { l: 'Status', w: 120, f: 0, card: 'secondary' },
        ]}
        rows={asks.map((a) => ({
          id: a.id,
          c: [
            { v: a.what },
            { v: a.d, mono: true, sort: a.at },
            { v: a.detail, small: true },
            { v: ST[a.st][0], chip: ST[a.st][1] },
          ],
        }))}
        emptyText="No corrections or swaps asked for yet. Anything you ask for shows here with its decision."
      />
      <Note top={12}>These are your own records. A company admin or your lead sees the same figures.</Note>
    </>
  )
}
