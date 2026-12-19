import { useCoverageServer } from '@/domain/counties/useCoverageServer'
import { useBookServer } from '@/domain/clients/useBookServer'
import { useSlaServer } from '@/domain/sla/useSlaServer'
import { useOrdersServer } from '@/domain/orders/useOrdersServer'
import { useStaffServer } from '@/domain/people/useStaffServer'
import { useInvoicesServer } from '@/domain/invoices/useInvoicesServer'
import { useLeadsServer } from '@/domain/leads/useLeadsServer'
import { useReportsServer } from '@/domain/reports/useReportsServer'
import { useAttendanceServer } from '@/domain/attendance/useAttendanceServer'
import { useLeaveServer } from '@/domain/leave/useLeaveServer'
import { useLoansServer } from '@/domain/loans/useLoansServer'
import { usePettyServer } from '@/domain/pettyCash/usePettyServer'
import { useHiringServer } from '@/domain/recruitment/useHiringServer'
import { usePayrollServer } from '@/domain/payroll/usePayrollServer'
import { useNotificationsServer } from '@/domain/notifications/useNotificationsServer'
import { useApprovalWatch } from '@/domain/approvals/useApprovals'
import { useWorkflowServer } from '@/domain/company/useWorkflowServer'
import { useLayoutServer } from '@/domain/appearance/useLayoutServer'

export default function ServerSync() {
  useCoverageServer()
  useBookServer()
  useSlaServer()
  useOrdersServer()
  useStaffServer()
  useInvoicesServer()
  useLeadsServer()
  useReportsServer()
  useNotificationsServer()
  useAttendanceServer()
  useLeaveServer()
  useLoansServer()
  usePettyServer()
  useHiringServer()
  usePayrollServer()
  useWorkflowServer()
  useApprovalWatch()
  useLayoutServer()
  return null
}
