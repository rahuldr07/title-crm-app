import { RequireCap } from '@/shared/ui/RequireCap'
import { WorkflowTab } from './tabs/WorkflowTab'

export default function WorkflowSection() {
  return (
    <RequireCap cap="people">
      <WorkflowTab />
    </RequireCap>
  )
}
