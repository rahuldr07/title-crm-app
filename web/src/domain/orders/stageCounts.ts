import type { Order } from '@/data/types'
import { orderState } from './orderState'

export const FLOW = ['search', 'wip', 'sq', 'typing', 'tqc', 'rts', 'upload'] as const
export const WAITING = ['docreq', 'hold', 'fee', 'eff', 'clar'] as const

export interface StageCount {
  code: string
  n: number
  late: number
}

export function stageCounts(orders: Order[], hit: (o: Order) => boolean): StageCount[] {
  const open = orders.filter((o) => !o.done && hit(o))
  return [...FLOW, ...WAITING].map((code) => {
    const at = open.filter((o) => o.stt === code)
    return { code, n: at.length, late: at.filter((o) => orderState(o) === 'late').length }
  })
}
