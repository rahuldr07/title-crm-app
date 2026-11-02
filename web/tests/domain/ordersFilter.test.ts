import { describe, expect, it } from 'vitest'
import { now } from '@/shared/lib/clock'
import { allOrders } from '@/domain/orders/orders'
import { countyKey, facetOk, matchesQuery, ownerOf, searchText, viewOk, type OrdersFilter } from '@/domain/orders/ordersFilter'

const none: OrdersFilter = { stages: [], clients: [], products: [], dept: 'all', staff: 'all', due: 'all', county: 'all', window: 'all', owner: 'all', pill: 'all', query: '' }
const orders = allOrders()
const wallClock = now()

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

  it('builds the search text and the match from one source', () => {
    const o = orders[0]!
    expect(matchesQuery(o, searchText(o))).toBe(true)
  })

  it('narrows by county, which is named with its state', () => {
    const o = { ...orders[0]!, co: 'Cambria', st: 'PA' }
    expect(countyKey(o)).toBe('Cambria, PA')
    expect(facetOk(o, { ...none, county: 'Cambria, PA' })).toBe(true)
    expect(facetOk(o, { ...none, county: 'Cambria, OH' })).toBe(false)
    expect(facetOk(o, { ...none, county: 'Cambria, OH' }, 'co')).toBe(true)
  })

  it('narrows by due window', () => {
    const o = orders[0]!
    const at = (h: number) => ({ ...o, done: false, due: new Date(wallClock.getTime() + h * 3600_000) })
    expect(facetOk(at(-3), { ...none, window: 'late' })).toBe(true)
    expect(facetOk(at(2), { ...none, window: 'soon' })).toBe(true)
    expect(facetOk(at(2), { ...none, window: 'late' })).toBe(false)
    expect(facetOk(at(48), { ...none, window: 'later' })).toBe(true)
    expect(facetOk(at(48), { ...none, window: 'today' })).toBe(false)
  })

  it('narrows by whoever holds the stage the order is at', () => {
    const o = orders.find((x) => ownerOf(x))!
    expect(facetOk(o, { ...none, owner: ownerOf(o)! })).toBe(true)
    expect(facetOk(o, { ...none, owner: 'nobody' })).toBe(false)
  })
})
