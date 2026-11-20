import { useEffect, useState } from 'react'
import { useApprovalCount } from '@/domain/approvals/approvalCount'
import { useSession } from '@/domain/auth/SessionProvider'
import { usePastDueCount } from '@/domain/orders/orderCounts'
import { useBrokenLinks } from '@/domain/counties/links'
import { followUpCount, useLeads } from '@/domain/leads/leads'
import { useLeadBook } from '@/domain/leads/leadBook'
import { useReportsBook } from '@/domain/reports/reportsBook'
import { navCountsFrom } from '@/domain/reports/reports.map'
import { useTeamOthers } from '@/domain/orders/useDesk'
import { teamCounts } from '@/domain/orders/desk'
import { useServerExceptions } from '@/domain/assignment/useAssignmentServer'
import { useOrders } from '@/domain/orders/orders'
import { now, wallNow } from '@/shared/lib/clock'
import type { NavCounts } from './badges'

function useTeamBadge(): number {
  const { me, can, authority } = useSession()
  const server = authority === 'server'
  const on = can('assign')
  const orders = useOrders()
  const others = useTeamOthers()
  const stages = useServerExceptions().data?.groups.flatMap((g) => g.stages)
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!on) return
    let live = true
    void import('@/domain/orders/teamBadge').then((m) => {
      if (live) setN(server ? m.serverUrgent(stages ?? [], wallNow()) : m.seedTeamBadge(me.id, now()))
    })
    return () => {
      live = false
    }
  }, [on, server, orders, stages, me.id])
  return on ? n + (server ? teamCounts(others, wallNow()).look : 0) : 0
}

export function useNavCounts(): NavCounts {
  const leads = useLeads()
  useLeadBook()
  const reports = useReportsBook()
  const seed = { overdue: usePastDueCount(), followUps: followUpCount(leads), brokenLinks: useBrokenLinks().length }
  const team = useTeamBadge()
  const approvals = useApprovalCount()
  return { ...(reports.server ? navCountsFrom(reports.badges) : seed), team, approvals }
}
