import { useLeaveBook } from '@/domain/leave/leaveBook'
import { RequireCap } from '@/shared/ui/RequireCap'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { LeavePolicy } from './LeavePolicy'
import { PolicyPanel } from './server/PolicyPanel'
import { useVariant } from '@/shared/lib/appearance'

export default function LeavePolicySection() {
  const reference = useVariant() === 'reference'
  const book = useLeaveBook()
  const seed = (
    <RequireCap cap="people">
      <LeavePolicy />
    </RequireCap>
  )
  return <ServerScreen title={reference ? 'Leave rules and types' : 'Leave policy and kinds'} needs={['leave.request']} connected={book.server} server={<PolicyPanel />} seed={seed} />
}
