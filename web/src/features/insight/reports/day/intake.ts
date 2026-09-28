import type { Client } from '@/data/types'
import type { EditedOrder } from '@/domain/orders/orders'

export const intakeByClient = (os: readonly EditedOrder[], books: readonly Client[]) =>
  [...new Set(os.map((o) => o.cl))].sort().map((n) => {
    const mine = os.filter((o) => o.cl === n)
    return {
      n,
      count: mine.length,
      pct: Math.round((mine.length / os.length) * 100),
      value: mine.reduce((a, o) => a + o.fee, 0),
      terms: books.find((c) => c.n === n)?.terms ?? '—',
    }
  })
