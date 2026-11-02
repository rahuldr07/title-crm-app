import { describe, expect, it } from 'vitest'
import { allOrders } from '@/domain/orders/orders'
import type { StatusRow } from '@/domain/company/statuses'
import { stageCounts } from '@/domain/orders/stageCounts'

const all = () => true

describe('stageCounts', () => {
  const rows = stageCounts(allOrders(), all)

  it("lists the flow in the company's order, then the waiting stages", () => {
    expect(rows.map((r) => r.code)).toEqual([
      'search', 'wip', 'sq', 'typing', 'tqc', 'rts', 'upload', 'hold', 'docreq', 'fee', 'eff', 'clar',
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
      ['hold', 0, 0],
      ['docreq', 1, 0],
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

  describe('follows the company statuses', () => {
    const at = (stt: string) => ({ ...allOrders()[0]!, stt, done: false }) as ReturnType<typeof allOrders>[number]
    const orders = [at('typing'), at('typing'), at('search'), at('escrow'), at('sent'), at('canc')]
    const rows = (statuses: StatusRow[]) => stageCounts(orders, all, statuses)

    it('keeps the flow in the company order, then waiting, and drops the ended statuses', () => {
      const out = rows([
        ['typing', ['Typing', '#a']],
        ['search', ['Search', '#b']],
        ['hold', ['Hold', '#c']],
        ['sent', ['Sent', '#d']],
        ['canc', ['Canceled', '#e']],
      ])
      expect(out.map((r) => [r.code, r.n, r.wait])).toEqual([
        ['typing', 2, false],
        ['search', 1, false],
        ['hold', 0, true],
      ])
    })

    it('gives an added status a waiting tile and counts its orders', () => {
      const out = rows([
        ['search', ['Search', '#b']],
        ['escrow', ['Escrow', '#c']],
      ])
      expect(out.find((r) => r.code === 'escrow')).toMatchObject({ n: 1, wait: true })
    })

    it('has no tile for a removed status', () => {
      expect(rows([['search', ['Search', '#b']]]).map((r) => r.code)).toEqual(['search'])
    })
  })
})
