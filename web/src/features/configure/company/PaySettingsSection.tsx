import { RequireCap } from '@/shared/ui/RequireCap'
import { PayrollTab } from './tabs/PayrollTab'

export default function PaySettingsSection() {
  return (
    <RequireCap cap="people">
      <PayrollTab />
    </RequireCap>
  )
}
