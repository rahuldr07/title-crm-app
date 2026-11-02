import { describe, expect, it } from 'vitest'
import { allOrders } from '@/domain/orders/orders'
import { stageCounts } from '@/domain/orders/stageCounts'

const all = () => true

describe('stageCounts', () => {
  const rows = stageCounts(allOrders(), all)

  it('lists the flow in workflow order, then the waiting stages', () => {
    expect(rows.map((r) => r.code)).toEqual([
      'search', 'wip', 'sq', 'typing', 'tqc', 'rts', 'upload', 'docreq', 'hold', 'fee', 'eff', 'clar',
    ])
  })

  it('counts the seed orders per stage', () => {
    expect(rows.map(({ code, n, late }) => [code, n, late])).toEqual([
      ['search', 10, 1],
      ['wip', 1, 0],
      ['sq', 22, 1],
      ['typing', 10, 0],
      ['tqc', 23, 0],
      ['rts', 9, 0],
      ['upload', 0, 0],
      ['docreq', 1, 0],
      ['hold', 0, 0],
      ['fee', 0, 0],
      ['eff', 0, 0],
      ['clar', 0, 0],
    ])
  })

  it('counts only the orders that pass the filter', () => {
    const only = stageCounts(allOrders(), (o) => o.cl === 'MGR')
    expect(only.reduce((s, r) => s + r.n, 0)).toBeLessThan(rows.reduce((s, r) => s + r.n, 0))
  })

  it('never counts a delivered order', () => {
    const open = rows.reduce((s, r) => s + r.n, 0)
    expect(open).toBe(allOrders().filter((o) => !o.done && !['sent', 'canc'].includes(o.stt)).length)
  })
})
