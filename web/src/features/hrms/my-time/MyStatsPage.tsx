import { useSession } from '@/domain/auth/SessionProvider'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { Banner } from '@/shared/ui/Banner'
import { StatsPanel } from '@/shared/ui/stats/PersonStats'
import { StatsSkeleton } from '@/shared/ui/stats/StatsSkeleton'

export default function MyStatsPage() {
  const { me, account } = useSession()
  const book = useAttendanceBook()
  if (account && !book.server) return <StatsSkeleton />
  const mineId = book.server ? book.today?.day.staff_member_id : me.id
  return mineId ? (
    <StatsPanel personId={mineId} />
  ) : (
    <Banner tone="warning" title="Your account has no staff record">
      Stats belong to a staff record. A company admin can link one under People, on the person’s page.
    </Banner>
  )
}
