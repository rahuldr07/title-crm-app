import type { Order } from '@/data/types'
import { hh, orderAtRisk, orderPlan } from '@/domain/assignment/sla'

export function dueNote(o: Order, stageName: (stage: string) => string): string | undefined {
  if (o.srv) return o.srv.slaStanding === 'at_risk' ? 'At risk of missing its deadline' : undefined
  const plan = orderPlan(o)
  if (orderAtRisk(o)) return `Short ${hh(plan.short)} for the stages left`
  const behind = plan.rows.find((r) => r.behind)
  return plan.behind && behind ? `Behind its ${stageName(behind.stage)} checkpoint` : undefined
}
