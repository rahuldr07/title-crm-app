import { Btn } from '@/shared/ui/Button'
import { useGo } from '@/shared/hooks/useGo'
import { useUi } from '@/shared/ui/UiProvider'
import { useStaff } from '@/domain/people/roster'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { PunchCard } from './PunchCard'
import { CorrectionForm, OvertimeClaimForm, SwapAskForm } from './RequestForms'

export function PunchStrip() {
  const book = useAttendanceBook()
  const staff = useStaff()
  const navigate = useGo()
  const { openModal, closeModal, toast } = useUi()
  const mine = book.today?.day.staff_member_id
  const me = staff.find((p) => p.id === mine)
  const peers = staff
    .filter((p) => p.id !== mine && p.active !== false && me && p.dep.some((d) => me.dep.includes(d)))
    .map((p) => ({ id: p.id, name: p.n }))
  const done = (m: string) => {
    closeModal()
    toast(m)
  }
  const ready = !!mine && book.caps.punch
  return (
    <PunchCard
      extra={
        <>
          <Btn variant="outline" disabled={!ready} why="This needs a staff record with time clock access." onClick={() => openModal({ title: 'Correct a day', body: <CorrectionForm onDone={done} onCancel={closeModal} /> })}>
            Correct a day
          </Btn>
          <Btn variant="outline" disabled={!ready} why="This needs a staff record with time clock access." onClick={() => openModal({ title: 'Claim overtime', body: <OvertimeClaimForm onDone={done} onCancel={closeModal} /> })}>
            Claim overtime
          </Btn>
          <Btn
            variant="outline"
            disabled={!ready} why="This needs a staff record with time clock access."
            onClick={() =>
              peers.length
                ? openModal({ title: 'Ask someone to take a shift', body: <SwapAskForm peers={peers} onDone={done} onCancel={closeModal} /> })
                : toast('Nobody else is in your department to swap with')
            }
          >
            Swap a shift
          </Btn>
          <Btn variant="outline" onClick={() => navigate({ to: '/leave' })}>
            Leave
          </Btn>
        </>
      }
    />
  )
}
