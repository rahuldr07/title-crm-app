import { describe, expect, it } from 'vitest'
import { arrange, dropsChips, exactOf, holdsEnter, leftover, noneFound, serverGroups, type Ranked } from '@/app/search/merge'
import type { Found, OrderFound } from '@/domain/search/search'

const order = (number: string, strength: number, over: Partial<OrderFound> = {}): OrderFound => ({
  key: `/orders/${number}`,
  number,
  title: `${number} · 1 Main St`,
  sub: 'MGR · Typing',
  why: [],
  pills: [],
  strength,
  address: `/orders/${number}`,
  ...over,
})

const found = (over: Partial<Found> = {}): Found => ({ orders: null, people: null, clients: null, counties: null, invoices: null, holder: null, corrected: [], ...over })

const group = (heading: string, strength: number): Ranked => ({ heading, total: 1, items: [{ key: heading, label: heading, hint: heading }], strength })

const LATE_MARK = found({ orders: { total: 0, hits: [] } })

describe('when a reading of the words is dropped', () => {
  it('drops the chips when they leave no order and something else matched', () => {
    expect(dropsChips(LATE_MARK, 1, 1)).toBe(true)
  })

  it('keeps the chips while an order is found, while nothing else is, or when there are none', () => {
    expect(dropsChips(found({ orders: { total: 1, hits: [order('A', 1)] } }), 1, 3)).toBe(false)
    expect(dropsChips(LATE_MARK, 1, 0)).toBe(false)
    expect(dropsChips(LATE_MARK, 0, 3)).toBe(false)
  })

  it('waits for an answer before dropping, and when the person may not see orders', () => {
    expect(dropsChips(null, 1, 3)).toBe(false)
    expect(dropsChips(found(), 1, 3)).toBe(false)
  })
})

describe('the words an answer did not use', () => {
  it('names the typed words that no result holds', () => {
    const f = found({ orders: { total: 1, hits: [order('4192033-2', 1, { why: [{ label: 'Buyer', value: 'Rosa Garza', whole: false }] })] } })
    expect(leftover(['garza', 'zebra'], f)).toEqual(['zebra'])
    expect(leftover(['garza'], f)).toEqual([])
  })

  it('reads people, clients and counties as well as orders', () => {
    const f = found({ people: { total: 1, hits: [{ key: '/people/us', label: 'Uma Sankar', hint: 'Person', sub: 'Search' }] } })
    expect(leftover(['uma', 'search'], f)).toEqual([])
  })

  it('has nothing left over before an answer arrives', () => {
    expect(leftover(['garza'], null)).toEqual([])
  })
})

describe('Enter before the answer arrives', () => {
  it('is held while a number-like text is still being looked up', () => {
    expect(holdsEnter('4192345', true)).toBe(true)
    expect(holdsEnter('4192345-1', true)).toBe(true)
  })

  it('is not held for words, short numbers, or once the answer is in', () => {
    expect(holdsEnter('garza', true)).toBe(false)
    expect(holdsEnter('419', true)).toBe(false)
    expect(holdsEnter('4192345', false)).toBe(false)
  })

  it('opens only the order typed in full', () => {
    expect(exactOf(found({ orders: { total: 2, hits: [order('4192345-1', 5), order('4192345-2', 4)] } }))).toBe('/orders/4192345-1')
    expect(exactOf(found({ orders: { total: 1, hits: [order('4192345-1', 4)] } }))).toBeNull()
    expect(exactOf(null)).toBeNull()
  })
})

describe('arranging the groups', () => {
  const server = [group('Orders', 2), group('People', 3)]
  const local = [group('Pages', 3), group('Settings', 1)]

  it('puts the strongest group first and keeps the order of equals', () => {
    expect(arrange(local, server, false, []).map((g) => g.heading)).toEqual(['People', 'Pages', 'Orders', 'Settings'])
  })

  it('keeps the groups where they were once the highlight has moved, and puts new ones after', () => {
    expect(arrange(local, server, true, ['Orders', 'Pages']).map((g) => g.heading)).toEqual(['Orders', 'Pages', 'People', 'Settings'])
  })

  it('drops a group that has gone from what was shown', () => {
    expect(arrange([], server, true, ['Orders', 'Gone']).map((g) => g.heading)).toEqual(['Orders', 'People'])
  })
})

describe('the groups the server answer becomes', () => {
  const none = { search: {}, left: [] }

  it('leads with Orders, links to all of them, and says what the link leaves out', () => {
    const f = found({ orders: { total: 9, hits: [order('A', 1), order('B', 1)] } })
    const [orders] = serverGroups(f, ['a'], { search: { tier: 'rush' }, left: [] })
    expect(orders?.heading).toBe('Orders')
    expect(orders?.more).toMatchObject({ key: '/orders?tier=rush', label: 'See all 9 in Orders' })
    const [left] = serverGroups(f, ['a'], { search: {}, left: [{ key: 'due', label: 'Due tomorrow', source: 'due tomorrow' }] })
    expect(left?.more?.label).toBe('See all in Orders, without Due tomorrow')
  })

  it('offers no link when every order is already shown, or the words were corrected', () => {
    const all = found({ orders: { total: 2, hits: [order('A', 1), order('B', 1)] } })
    expect(serverGroups(all, ['a'], none)[0]?.more).toBeUndefined()
    const more = found({ orders: { total: 9, hits: [order('A', 1)] }, corrected: [{ typed: 'vandarbilt', read: 'vanderbilt' }] })
    expect(serverGroups(more, ['a'], none)[0]?.more).toBeUndefined()
  })

  it('leaves out a kind that found nothing or that the viewer may not see', () => {
    const f = found({ orders: { total: 0, hits: [] }, people: { total: 0, hits: [] }, invoices: null, counties: { total: 1, hits: [{ key: '/counties?c=x', label: 'Erie', hint: 'County', sub: 'PA' }] } })
    expect(serverGroups(f, ['erie'], none).map((g) => g.heading)).toEqual(['Counties'])
  })
})

describe('nothing found', () => {
  it('is said only when the answer is in and nothing local matched either', () => {
    expect(noneFound(found(), 0, false)).toBe(true)
    expect(noneFound(found(), 1, false)).toBe(false)
    expect(noneFound(found(), 0, true)).toBe(false)
    expect(noneFound(null, 0, false)).toBe(false)
    expect(noneFound(found({ orders: { total: 1, hits: [order('A', 1)] } }), 0, false)).toBe(false)
  })
})
