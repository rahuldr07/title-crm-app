import { useApprovalCount } from '@/domain/approvals/approvalCount'
import { useSession } from '@/domain/auth/SessionProvider'
import { useExceptionCount, usePastDueCount } from '@/domain/orders/orderCounts'
import { useBrokenLinks } from '@/domain/counties/links'
import { followUpCount, useLeads } from '@/domain/leads/leads'
import { useLeadBook } from '@/domain/leads/leadBook'
import { useReportsBook } from '@/domain/reports/reportsBook'
import { navCountsFrom } from '@/domain/reports/reports.map'
import { useTeamOthers } from '@/domain/orders/useDesk'
import { teamCounts } from '@/domain/orders/desk'
import { wallNow } from '@/shared/lib/clock'
import type { NavCounts } from './badges'

export function useNavCounts(): NavCounts {
  const { can } = useSession()
  const leads = useLeads()
  useLeadBook()
  const reports = useReportsBook()
  const exceptions = useExceptionCount()
  const seed = { overdue: usePastDueCount(), followUps: followUpCount(leads), brokenLinks: useBrokenLinks().length, exceptions: can('assign') ? exceptions : 0 }
  const others = useTeamOthers()
  const approvals = useApprovalCount()
  return { ...(reports.server ? navCountsFrom(reports.badges) : seed), team: teamCounts(others, wallNow()).look, approvals }
}
