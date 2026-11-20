import { useSession } from '@/domain/auth/SessionProvider'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { denied } from '@/domain/auth/capWords'
import { Banner } from '@/shared/ui/Banner'
import { StatsPanel, useBookGate } from '@/shared/ui/stats/PersonStats'
import { LateMarks } from './LateMarks'

export default function MyStatsPage() {
  const { me, account } = useSession()
  const book = useAttendanceBook()
  const gate = useBookGate()
  if (gate) return gate
  if (account && !book.server)
    return (
      <Banner tone="warning" title="You cannot read your time" top={16}>
        {denied('Reading your own time', 'attendance.punch', 'the server has not given it to your account')}
      </Banner>
    )
  const mineId = book.server ? book.today?.day.staff_member_id : me.id
  return mineId ? (
    <>
      <StatsPanel personId={mineId} />
      {book.server ? null : <LateMarks me={me} />}
    </>
  ) : (
    <Banner tone="warning" title="Your account has no staff record">
      Stats belong to a staff record. A company admin can link one under People, on the person’s page.
    </Banner>
  )
}
