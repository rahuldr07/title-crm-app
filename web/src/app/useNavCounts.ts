import { useMemo } from 'react'
import { useApprovalCount } from '@/domain/approvals/approvalCount'
import { useSession } from '@/domain/auth/SessionProvider'
import { usePastDueCount } from '@/domain/orders/orderCounts'
import { useBrokenLinks } from '@/domain/counties/links'
import { followUpCount, useLeads } from '@/domain/leads/leads'
import { useLeadBook } from '@/domain/leads/leadBook'
import { useReportsBook } from '@/domain/reports/reportsBook'
import { navCountsFrom } from '@/domain/reports/reports.map'
import { useTeamOthers } from '@/domain/orders/useDesk'
import { seedLook, teamCounts } from '@/domain/orders/desk'
import { useServerExceptions } from '@/domain/assignment/useAssignmentServer'
import { openExceptions, useOrders } from '@/domain/orders/orders'
import { serverUrgent, unplacedCounts, unplacedOrders } from '@/domain/orders/unplaced'
import { useDayLoads } from '@/domain/orders/dayLoad'
import { teamOf } from '@/domain/attendance/presence'
import { useStaff } from '@/domain/people/roster'
import { now, wallNow } from '@/shared/lib/clock'
import type { NavCounts } from './badges'

function useSeedTeam(on: boolean): number {
  const { me } = useSession()
  useOrders()
  const staff = useStaff()
  const others = useMemo(() => (on ? teamOf(staff).filter((p) => p.id !== me.id) : []), [on, staff, me.id])
  const loads = useDayLoads(others)
  return on ? seedLook(others, loads, now()).size + unplacedCounts(unplacedOrders(openExceptions(), now())).urgent : 0
}

export function useNavCounts(): NavCounts {
  const { can, authority } = useSession()
  const leads = useLeads()
  useLeadBook()
  const reports = useReportsBook()
  const server = authority === 'server'
  const seed = { overdue: usePastDueCount(), followUps: followUpCount(leads), brokenLinks: useBrokenLinks().length }
  const others = useTeamOthers()
  const exceptions = useServerExceptions()
  const seedTeam = useSeedTeam(!server && can('assign'))
  const serverTeam = teamCounts(others, wallNow()).look + serverUrgent(exceptions.data?.groups.flatMap((g) => g.stages) ?? [], wallNow())
  const approvals = useApprovalCount()
  return { ...(reports.server ? navCountsFrom(reports.badges) : seed), team: server ? serverTeam : seedTeam, approvals }
}
