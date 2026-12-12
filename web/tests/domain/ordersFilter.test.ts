import { describe, expect, it } from 'vitest'
import type { OrderStatus } from '@/data/types'
import { now } from '@/shared/lib/clock'
import { allOrders, type EditedOrder } from '@/domain/orders/orders'
import { countyKey, facetCounts, matchesFilters, matchesPill, orderViewer, ownerOf, pillsFor, searchText, type OrderViewer } from '@/domain/orders/ordersFilter'
import { matchesQuery } from '@/domain/search/seedMatch'

const NOW = now()
const hours = (h: number) => new Date(NOW.getTime() + h * 3600_000)
const base = allOrders()[0]!
const order = (id: string, stt: OrderStatus, due: number, a: Record<string, string>, more: Partial<EditedOrder> = {}): EditedOrder => ({
  ...base,
  id,
  stt,
  due: hours(due),
  a,
  done: false,
  ref: `REF-${id}`,
  ...more,
})

const A = order('A', 'typing', -3, { Search: 'kb', Typing: 'us' })
const B = order('B', 'search', -5, { Search: 'pk' }, { ref: 'CF-7781' })
const C = order('C', 'typing', 48, { Search: 'kb', 'Typing QC': 'us' })
const D = order('D', 'hold', 30, { Search: 'us', Typing: 'zz' }, { was: 'search' })
const E = order('E', 'sent', -40, { Search: 'us', 'Search QC': 'kb' }, { done: true, sentAt: hours(-41) })
const FIVE = [A, B, C, D, E]

const STAFF: OrderViewer = { id: 'us', lead: false, qc: false }
const QC: OrderViewer = { id: 'kb', lead: false, qc: true }
const LEAD: OrderViewer = { id: 'hw', lead: true, qc: false }

describe('the views each role sees', () => {
  it('gives staff, QC and leads their own views, the first being the default', () => {
    expect(pillsFor(STAFF).map((p) => p.key)).toEqual(['mine-now', 'my-waiting', 'coming', 'finished'])
    expect(pillsFor(QC).map((p) => p.key)).toEqual(['to-check', 'my-waiting', 'coming', 'finished'])
    expect(pillsFor(STAFF, true).map((p) => p.key)).toEqual(['open', 'late', 'due-soon', 'waiting', 'nobody', 'delivered'])
    expect(pillsFor(LEAD).map((p) => p.key)).toEqual(['open', 'late', 'due-soon', 'waiting', 'nobody', 'delivered'])
    expect(pillsFor(LEAD).some((p) => /charge/i.test(p.label))).toBe(false)
  })

  it('reads a QC viewer from the departments, and a lead is never QC', () => {
    expect(orderViewer({ id: 'kb', dep: ['Search QC'] }, false).qc).toBe(true)
    expect(orderViewer({ id: 'us', dep: ['Search'] }, false).qc).toBe(false)
    expect(orderViewer({ id: 'hw', dep: ['Typing QC'] }, true)).toEqual({ id: 'hw', lead: true, qc: false })
  })

  it('tells mine now from coming to me', () => {
    expect(matchesPill(A, 'mine-now', STAFF, NOW)).toBe(true)
    expect(matchesPill(A, 'coming', STAFF, NOW)).toBe(false)
    expect(matchesPill(C, 'coming', STAFF, NOW)).toBe(true)
    expect(matchesPill(C, 'mine-now', STAFF, NOW)).toBe(false)
    expect(matchesPill(D, 'mine-now', STAFF, NOW)).toBe(false)
  })

  it('finishes an order for whoever has no stage left on it, but not a cancelled one', () => {
    expect(matchesPill(E, 'finished', STAFF, NOW)).toBe(true)
    expect(matchesPill(C, 'finished', STAFF, NOW)).toBe(false)
    expect(matchesPill({ ...E, stt: 'canc', done: false }, 'finished', STAFF, NOW)).toBe(false)
  })

  it('puts only a QC stage the viewer holds under To check', () => {
    const F = order('F', 'sq', 20, { Search: 'us', 'Search QC': 'kb' })
    expect(matchesPill(F, 'to-check', QC, NOW)).toBe(true)
    expect(matchesPill(A, 'to-check', STAFF, NOW)).toBe(false)
    expect(matchesPill(A, 'mine-now', STAFF, NOW)).toBe(true)
  })

  it('lists an order due within four hours under Due soon', () => {
    const G = order('G', 'search', 2, { Search: 'pk' })
    expect(matchesPill(G, 'due-soon', LEAD, NOW)).toBe(true)
    expect(matchesPill(G, 'late', LEAD, NOW)).toBe(false)
    expect(matchesPill(A, 'due-soon', LEAD, NOW)).toBe(false)
  })

  it('counts every one of the five waiting statuses as waiting, and nothing else', () => {
    for (const stt of ['hold', 'docreq', 'fee', 'eff', 'clar'] as const) expect(matchesPill({ ...D, stt }, 'waiting', LEAD, NOW)).toBe(true)
    expect(matchesPill({ ...D, stt: 'search' }, 'waiting', LEAD, NOW)).toBe(false)
    expect(matchesPill(D, 'my-waiting', STAFF, NOW)).toBe(true)
    expect(matchesPill({ ...D, a: { Search: 'zz', Typing: 'us' } }, 'my-waiting', STAFF, NOW)).toBe(false)
    expect(matchesPill(D, 'my-waiting', { id: 'nobody-here', lead: false, qc: false }, NOW)).toBe(false)
    expect(matchesPill(D, 'waiting', { id: 'nobody-here', lead: false, qc: false }, NOW)).toBe(true)
  })

  it('puts an order on Nobody on it when its current stage has no holder', () => {
    expect(matchesPill(C, 'nobody', LEAD, NOW)).toBe(true)
    expect(matchesPill(A, 'nobody', LEAD, NOW)).toBe(false)
    expect(matchesPill(D, 'nobody', LEAD, NOW)).toBe(false)
  })

  it('sorts the lead views by state', () => {
    expect(FIVE.filter((o) => matchesPill(o, 'open', LEAD, NOW)).map((o) => o.id)).toEqual(['A', 'B', 'C', 'D'])
    expect(FIVE.filter((o) => matchesPill(o, 'late', LEAD, NOW)).map((o) => o.id)).toEqual(['A', 'B'])
    expect(FIVE.filter((o) => matchesPill(o, 'delivered', LEAD, NOW)).map((o) => o.id)).toEqual(['E'])
  })
})

describe('filter counts', () => {
  it('counts each due option with the other filters applied', () => {
    expect(facetCounts(FIVE, {}, 'due', LEAD, NOW).late).toBe(2)
    expect(facetCounts(FIVE, { stage: ['typing'] }, 'due', LEAD, NOW).late).toBe(1)
    expect(facetCounts(FIVE, { due: ['later'] }, 'due', LEAD, NOW).late).toBe(2)
  })

  it('resolves With: Me to the viewer, and counts Nobody yet', () => {
    expect(facetCounts(FIVE, {}, 'with', STAFF, NOW).me).toBe(2)
    expect(facetCounts(FIVE, {}, 'with', LEAD, NOW).me).toBeUndefined()
    expect(facetCounts(FIVE, {}, 'with', LEAD, NOW).nobody).toBe(1)
    expect(matchesFilters(A, { with: ['me'] }, STAFF, NOW)).toBe(true)
    expect(matchesFilters(A, { with: ['me'] }, LEAD, NOW)).toBe(false)
  })

  it('searches the client file number too', () => {
    expect(matchesFilters(B, { query: 'cf-7781' }, LEAD, NOW)).toBe(true)
    expect(matchesFilters(A, { query: 'cf-7781' }, LEAD, NOW)).toBe(false)
    expect(searchText(B)).toContain('CF-7781')
  })

  it('narrows by client, county and signals', () => {
    expect(matchesFilters(A, { client: [A.cl] }, LEAD, NOW)).toBe(true)
    expect(matchesFilters(A, { client: ['Nobody'] }, LEAD, NOW)).toBe(false)
    const cambria = { ...A, co: 'Cambria', st: 'PA' }
    expect(countyKey(cambria)).toBe('Cambria, PA')
    expect(matchesFilters(cambria, { county: ['Cambria, PA'] }, LEAD, NOW)).toBe(true)
    expect(matchesFilters(A, { signal: ['note'] }, LEAD, NOW, (o) => (o.id === 'A' ? ['note'] : []))).toBe(true)
    expect(matchesFilters(B, { signal: ['note'] }, LEAD, NOW, (o) => (o.id === 'A' ? ['note'] : []))).toBe(false)
  })

  it('matches the search text ignoring case and padding', () => {
    expect(matchesQuery(A, `  ${A.prop.split(' ')[1]!.toUpperCase()} `)).toBe(true)
    expect(matchesQuery(A, 'zzzz-no-such')).toBe(false)
    expect(matchesQuery(A, 'a b')).toBe(true)
  })

  it('names whoever holds the stage the order is at', () => {
    expect(ownerOf(A)).toBe('us')
    expect(ownerOf(C)).toBeUndefined()
  })
})
