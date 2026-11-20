import type { Order } from '@/data/types'
import { currentStatuses, type StatusRow } from '@/domain/company/statuses'
import { orderState } from './orderState'
import { stageKind } from './statusGlyph'

export interface StageCount {
  code: string
  n: number
  late: number
  wait: boolean
}

export function stageCounts(
  orders: Order[],
  hit: (o: Order) => boolean,
  statuses: readonly StatusRow[] = currentStatuses(),
): StageCount[] {
  const open = orders.filter((o) => !o.done && hit(o))
  const kinds = statuses.map(([code]) => ({ code, kind: stageKind(code) })).filter((s) => s.kind !== 'end')
  return [...kinds.filter((s) => s.kind === 'flow'), ...kinds.filter((s) => s.kind === 'waiting')].map(({ code, kind }) => {
    const at = open.filter((o) => o.stt === code)
    return { code, n: at.length, late: at.filter((o) => orderState(o) === 'late').length, wait: kind === 'waiting' }
  })
}

export const BOARD_FOLD: Readonly<Record<string, string>> = { wip: 'search', upload: 'rts' }

export const boardStageOf = (o: Pick<Order, 'stt'>): string => BOARD_FOLD[o.stt] ?? o.stt

export function boardCounts(orders: Order[], hit: (o: Order) => boolean, statuses: readonly StatusRow[] = currentStatuses()): StageCount[] {
  const rows = stageCounts(orders, hit, statuses)
  const into = (code: string) => rows.filter((r) => r.code === code || BOARD_FOLD[r.code] === code)
  return rows.filter((r) => !BOARD_FOLD[r.code]).map((r) => ({ ...r, n: into(r.code).reduce((a, x) => a + x.n, 0), late: into(r.code).reduce((a, x) => a + x.late, 0) }))
}
