import type { Order } from '@/data/types'
import { deliveryOf, isOpen, orderState } from '@/domain/orders/orderState'

export const dashRows = (orders: readonly Order[], stageName: (k: string) => string) =>
  orders.map((o) => ({
    o,
    sent: deliveryOf(o),
    age: o.age.replace(/ in (.+)$/, (_, s: string) => ` in ${stageName(s)}`),
  }))

export type Board = 'late' | 'soon' | 'open'

export const boardHit = (o: Order, board: Board): boolean => (board === 'open' ? isOpen(o) : orderState(o) === board)

export const boardOrders = (orders: readonly Order[], board: Board, stages: readonly string[]): Order[] =>
  orders.filter((o) => boardHit(o, board) && (!stages.length || stages.includes(o.stt)))

const BOARD_TITLE: Record<Board, string> = {
  late: 'Past due — needs attention first',
  soon: 'Due within 4 hours — act now',
  open: 'Open orders',
}

export const boardTitle = (board: Board, count: number, stages: readonly string[], name: (code: string) => string): string => {
  const base = BOARD_TITLE[board]
  if (!stages.length) return base
  return `${base.split(' — ')[0]} in ${stages.map(name).join(', ')} — ${count} order${count === 1 ? '' : 's'}`
}
