import { describe, expect, it } from 'vitest'
import { feeCell, feeLabel, feeTotal, totalLabel, totalCents } from '@/domain/orders/orderFee'
import type { Order } from '@/data/types'

const server = (feeText: string | null) => ({ fee: feeText === null ? 0 : Number(feeText), srv: { feeText } as NonNullable<Order['srv']> })
const seed = (fee: number) => ({ fee })

describe('server order fees', () => {
  it('says not priced for an order with no fee instead of $0.00', () => {
    expect(feeLabel(server(null))).toBe('not priced')
    expect(feeCell(server(null))).toBe('not priced')
  })

  it('keeps a priced fee as the server wrote it', () => {
    expect(feeLabel(server('1234.50'))).toBe('$1,234.50')
    expect(feeCell(server('1234.50'))).toBe('1234.50')
    expect(feeLabel(server('0.00'))).toBe('$0.00')
  })

  it('shows a seed order the way it always has', () => {
    expect(feeLabel(seed(150))).toBe('$150.00')
    expect(feeCell(seed(150))).toBe(150)
  })

  it('adds in whole cents so floats cannot drift', () => {
    const rows = Array.from({ length: 10 }, () => server('0.10'))
    expect(feeTotal(rows)).toEqual({ total: '1.00', unpriced: 0 })
    expect(feeTotal([server('0.1'), server('0.2')]).total).toBe('0.30')
    expect(0.1 + 0.2).not.toBe(0.3)
  })

  it('counts unpriced orders apart from the total', () => {
    const t = feeTotal([server('100.00'), server(null), server(null)])
    expect(t).toEqual({ total: '100.00', unpriced: 2 })
    expect(totalLabel(t)).toBe('$100.00 + 2 not priced')
    expect(totalCents(t)).toBe(10000)
    expect(totalLabel(feeTotal([server('5.25')]))).toBe('$5.25')
  })
})
