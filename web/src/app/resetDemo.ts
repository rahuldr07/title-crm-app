import { resetDemoData } from '@/shared/lib/persisted'
import type { ConfirmSpec } from '@/shared/ui/Confirm'

export const RESET_DEMO_CONFIRM: ConfirmSpec = {
  intent: 'loss',
  title: 'Reset the demo data?',
  body: 'Every change made in this browser goes back to the sample data: orders, invoices, leads, clients, leave, attendance, payroll, settings and the rest. Other tabs reset too. This cannot be undone.',
  confirm: 'Reset demo data',
  cancel: 'Keep my changes',
  onConfirm: resetDemoData,
}
