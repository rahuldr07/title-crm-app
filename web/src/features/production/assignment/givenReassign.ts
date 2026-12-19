import type { Order } from '@/data/types'
import { isOpen } from '@/domain/orders/orderState'
import type { TreeStage } from '@/shared/ui/AssignTree'
import { seedStageOf } from './givenDay'

export type GivenChange = { kind: 'seed'; orderId: string; stage: string } | { kind: 'server'; number: string }

export function givenChange(row: TreeStage, may: boolean, server: boolean, order: Order | undefined): GivenChange | null {
  if (!may) return null
  if (server) return order && !isOpen(order) ? null : { kind: 'server', number: row.number }
  const stage = row.stage ? seedStageOf(row.stage) : undefined
  if (!order || !stage || !isOpen(order)) return null
  return { kind: 'seed', orderId: order.id, stage }
}
