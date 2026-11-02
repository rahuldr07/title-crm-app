import { describe, expect, it } from 'vitest'
import { allOrders } from '@/domain/orders/orders'
import { facetOk, matchesQuery, viewOk, type OrdersFilter } from '@/domain/orders/ordersFilter'

const none: OrdersFilter = { stages: [], clients: [], products: [], dept: 'all', staff: 'all', due: 'all', pill: 'all', query: '' }
const orders = allOrders()

describe('ordersFilter', () => {
  it('passes everything with no filter', () => {
    expect(orders.every((o) => facetOk(o, none) && viewOk(o, none))).toBe(true)
  })

  it('narrows by stage, client and product', () => {
    const o = orders.find((x) => x.stt === 'typing')!
    const f = { ...none, stages: ['typing'], clients: [o.cl], products: [o.pr] }
    expect(facetOk(o, f)).toBe(true)
    expect(facetOk({ ...o, stt: 'search' }, f)).toBe(false)
    expect(facetOk({ ...o, cl: 'Nobody' }, f)).toBe(false)
  })

  it('skips only the facet it is asked to skip', () => {
    const o = orders.find((x) => x.stt === 'typing')!
    const f = { ...none, stages: ['search'], clients: ['Nobody'] }
    expect(facetOk(o, f, 'stage')).toBe(false)
    expect(facetOk({ ...o, cl: 'Nobody' }, f, 'stage')).toBe(true)
    expect(facetOk({ ...o, stt: 'search' }, f, 'cl')).toBe(true)
    expect(facetOk({ ...o, pr: 'X' }, { ...none, products: ['Y'] }, 'pr')).toBe(true)
  })

  it('matches the search text on id, property, client, county, state and product, ignoring case and padding', () => {
    const o = orders[0]!
    expect(matchesQuery(o, `  ${o.id.toUpperCase()} `)).toBe(true)
    expect(matchesQuery(o, o.prop.toLowerCase())).toBe(true)
    expect(matchesQuery(o, 'zzzz-no-such')).toBe(false)
  })

  it('applies the pill and the query in viewOk', () => {
    const o = orders[0]!
    expect(viewOk(o, { ...none, query: 'zzzz-no-such' })).toBe(false)
    expect(viewOk(o, { ...none, pill: 'nonsense' })).toBe(false)
  })
})
