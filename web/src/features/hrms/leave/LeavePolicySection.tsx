import { useLeaveBook } from '@/domain/leave/leaveBook'
import { RequireCap } from '@/shared/ui/RequireCap'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { LeavePolicy } from './LeavePolicy'
import { PolicyPanel } from './server/PolicyPanel'

export default function LeavePolicySection() {
  const book = useLeaveBook()
  const seed = (
    <RequireCap cap="people">
      <LeavePolicy />
    </RequireCap>
  )
  return <ServerScreen title="Leave policy and kinds" needs={['leave.request']} connected={book.server} server={<PolicyPanel />} seed={seed} />
}
