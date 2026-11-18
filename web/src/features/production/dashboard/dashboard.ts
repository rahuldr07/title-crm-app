import type { Order } from '@/data/types'
import { isHeld } from '@/domain/assignment/sla'
import { matchesPill } from '@/domain/orders/ordersFilter'
import { deliveryOf, isOpen, orderState } from '@/domain/orders/orderState'

export const dashRows = (orders: readonly Order[], stageName: (k: string) => string) =>
  orders.map((o) => ({
    o,
    sent: deliveryOf(o),
    age: o.age.replace(/ in (.+)$/, (_, s: string) => ` in ${stageName(s)}`),
  }))

export type Board = 'late' | 'soon' | 'waiting' | 'open'

export const boardHit = (o: Order, board: Board): boolean =>
  board === 'open' ? isOpen(o) : board === 'waiting' ? isOpen(o) && isHeld(o.stt) : orderState(o) === board

export const nobodyCount = (orders: readonly Order[], at: Date): number =>
  orders.filter((o) => matchesPill(o, 'nobody', { id: '', lead: true, qc: false }, at)).length

export function waitingSummary(orders: readonly Order[], name: (code: string) => string): string {
  const by = new Map<string, number>()
  for (const o of orders) if (boardHit(o, 'waiting')) by.set(o.stt, (by.get(o.stt) ?? 0) + 1)
  return [...by].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([code, n]) => `${n} ${name(code)}`).join(' · ')
}

export const boardOrders = (orders: readonly Order[], board: Board, stages: readonly string[]): Order[] =>
  orders.filter((o) => boardHit(o, board) && (!stages.length || stages.includes(o.stt)))

const BOARD_TITLE: Record<Board, string> = {
  late: 'Past due — needs attention first',
  soon: 'Due within 4 hours — act now',
  waiting: 'Waiting on someone — by status',
  open: 'Open orders',
}

export const boardTitle = (board: Board, count: number, stages: readonly string[], name: (code: string) => string): string => {
  const base = BOARD_TITLE[board]
  if (!stages.length) return base
  return `${base.split(' — ')[0]} in ${stages.map(name).join(', ')} — ${count} order${count === 1 ? '' : 's'}`
}
