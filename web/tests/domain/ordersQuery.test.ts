import { beforeAll, describe, expect, it } from 'vitest'
import type { OrderStatus } from '@/data/types'
import { now } from '@/shared/lib/clock'
import { setStaffZone } from '@/shared/lib/ist'
import { startsWord, words } from '@/shared/lib/words'
import { statusCode } from '@/domain/clients/clients.map'
import { allOrders, type EditedOrder } from '@/domain/orders/orders'
import { matchesPill, orderViewer, type OrderViewer } from '@/domain/orders/ordersFilter'
import { countsFrom, listParams, type FacetNames } from '@/domain/orders/ordersList.api'
import { seedList, seedNeighbours, searchOf, type OrdersQuery, type SeedContext } from '@/domain/orders/ordersQuery'
import { queryOf, viewOf } from '@/features/production/orders/ordersView'
import { ordersSearch } from '@/features/production/orders/ordersSearch'

const NOW = now()
const hours = (h: number) => new Date(NOW.getTime() + h * 3600_000)
const base = allOrders()[0]!
const order = (id: string, stt: OrderStatus, due: number, a: Record<string, string>, more: Partial<EditedOrder> = {}): EditedOrder => ({
  ...base,
  id,
  stt,
  due: hours(due),
  recv: hours(due - 100 - Number(id.length)),
  a,
  done: false,
  ref: `REF-${id}`,
  cl: 'MGR',
  ...more,
})

const ORDERS: EditedOrder[] = [
  order('A', 'typing', -3, { Search: 'kb', Typing: 'us' }, { prop: '9 Oak, Erie', co: 'Erie', st: 'PA' }),
  order('B', 'search', -5, { Search: 'pk' }, { cl: 'NTC', prop: '3 Elm, Erie', co: 'Erie', st: 'PA' }),
  order('C', 'typing', 48, { Search: 'kb', 'Typing QC': 'us' }, { prop: '7 Ash, Butler', co: 'Butler', st: 'PA' }),
  order('D', 'hold', 30, { Search: 'us', Typing: 'zz' }, { was: 'search' }),
  order('E', 'sent', -40, { Search: 'us', 'Search QC': 'kb' }, { done: true, sentAt: hours(-41) }),
  order('F', 'upload', 10, { Search: 'us', RTS: 'gk' }),
  order('G', 'canc', 12, { Search: 'us' }),
  order('H', 'rts', 2, { RTS: 'us' }, { prop: '1 Fir, Butler', co: 'Butler', st: 'PA' }),
  order('I', 'sent', -90, { Search: 'pk' }, { done: true, sentAt: hours(-80), cl: 'NTC' }),
  order('J', 'sq', 5, { Search: 'us', 'Search QC': 'kb' }, { prop: '5 Pine, Butler', co: 'Butler', st: 'OH' }),
]

const STAFF: OrderViewer = orderViewer({ id: 'us', dep: ['Search'] }, false)
const QC: OrderViewer = orderViewer({ id: 'kb', dep: ['Search QC'] }, false)
const LEAD: OrderViewer = orderViewer({ id: 'hw' }, true)

const ctx = (viewer: OrderViewer): SeedContext => ({ viewer, at: NOW, signals: () => [], nameOf: (id) => id })

const query = (over: Partial<OrdersQuery> = {}): OrdersQuery => ({ view: 'open', filters: {}, sort: 'due', dir: 'asc', offset: 0, after: null, limit: 25, counts: true, ...over })

const ids = (viewer: OrderViewer, q: OrdersQuery): string[] => seedList(ORDERS, q, ctx(viewer)).rows.map((o) => o.id)

const names: FacetNames = {
  client: new Map([['c-mgr', 'MGR'], ['c-ntc', 'NTC']]),
  product: new Map(),
  county: new Map([['Erie, PA', 'Erie, PA'], ['Butler, PA', 'Butler, PA'], ['Butler, OH', 'Butler, OH']]),
}

const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })

const STAGE_OF: Record<string, string> = { search: 'Search', wip: 'Search', sq: 'Search QC', typing: 'Typing', tqc: 'Typing QC', rts: 'RTS', upload: 'RTS' }

const HELD = ['hold', 'docreq', 'fee', 'eff', 'clar']

function reference(p: URLSearchParams, viewer: OrderViewer): { ids: string[]; total: number; view: Record<string, number> } {
  const clientId = (name: string) => [...names.client].find(([, n]) => n === name)![0]
  const rows = ORDERS.map((o) => ({
    o,
    open: o.stt !== 'sent' && o.stt !== 'canc',
    held: HELD.includes(o.stt),
    stage: STAGE_OF[o.stt === 'hold' || o.stt === 'docreq' ? (o.was ?? o.stt) : o.stt],
  }))
  const holder = (r: (typeof rows)[number]) => (r.stage ? r.o.a[r.stage] : undefined)
  const mine = (r: (typeof rows)[number]) => Object.keys(r.o.a).filter((s) => r.o.a[s] === viewer.id)
  const order = ['Search', 'Search QC', 'Typing', 'Typing QC', 'RTS']
  const at = (r: (typeof rows)[number]) => (r.o.stt === 'sent' ? 5 : r.stage ? order.indexOf(r.stage) : -1)
  const late = (r: (typeof rows)[number]) => r.open && !r.held && +r.o.due < +NOW
  const soon = (r: (typeof rows)[number]) => r.open && !r.held && +r.o.due >= +NOW && +r.o.due - +NOW < 4 * 3600_000
  const views: Record<string, (r: (typeof rows)[number]) => boolean> = {
    all: () => true,
    open: (r) => r.open,
    late,
    due_soon: soon,
    waiting: (r) => r.open && r.held,
    nobody: (r) => r.open && !r.held && !!r.stage && !holder(r),
    delivered: (r) => r.o.stt === 'sent',
    mine_now: (r) => r.open && (r.held ? r.o.stt === 'docreq' && r.o.a['Doc Req'] === viewer.id : holder(r) === viewer.id),
    to_check: (r) => r.open && (r.held ? r.o.stt === 'docreq' && r.o.a['Doc Req'] === viewer.id : holder(r) === viewer.id && !!r.stage?.endsWith('QC')),
    coming: (r) => r.open && !r.held && holder(r) !== viewer.id && mine(r).some((s) => order.indexOf(s) > at(r)),
    finished: (r) => r.o.stt !== 'canc' && mine(r).length > 0 && mine(r).every((s) => order.indexOf(s) < at(r)),
  }
  const day = (d: Date) => DAY.format(d)
  const window = (r: (typeof rows)[number]) => (late(r) ? 'late' : !r.open ? null : r.held ? 'paused' : day(r.o.due) <= day(NOW) ? 'today' : 'later')
  const facets: Record<string, (r: (typeof rows)[number]) => string[]> = {
    stage: (r) => [statusCode(r.o.stt)],
    due: (r) => [window(r) ?? ''],
    with: (r) => (r.open && !r.held && r.stage && !holder(r) ? ['nobody'] : r.open && holder(r) ? [holder(r)!, ...(holder(r) === viewer.id ? ['me'] : [])] : []),
    client: (r) => [clientId(r.o.cl)],
    county: (r) => (r.o.co ? [`${r.o.co}, ${r.o.st}`] : []),
  }
  const q = p.get('q')?.toLowerCase()
  const wordOf = (o: EditedOrder): string => [o.prop, o.cl, o.co, o.st, o.buyer, o.seller, o.parcel, o.instr].filter(Boolean).join(' ')
  const matched = rows.filter(
    (r) =>
      (!q || words(q).filter((w) => w.length >= 2).every((w) => startsWord(wordOf(r.o), w))) &&
      Object.entries(facets).every(([f, of]) => !p.getAll(f).length || p.getAll(f).some((v) => of(r).includes(v))),
  )
  const view = p.get('view') ?? 'all'
  const sort = p.get('sort') ?? 'due'
  const sign = p.get('dir') === 'desc' ? -1 : 1
  const key = (r: (typeof rows)[number]): number | string =>
    sort === 'received' ? +r.o.recv : sort === 'client' ? r.o.cl : sort === 'stage' ? at(r) : sort === 'property' ? r.o.prop : sort === 'holder' ? (holder(r) ?? '') : sort === 'delivered_at' ? +(r.o.sentAt ?? r.o.recv) : view === 'all' && !r.open && r.o.stt === 'sent' ? 1e15 - +r.o.due : +r.o.due
  const listed = matched
    .filter(views[view]!)
    .sort((a, b) => sign * (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) || (['property', 'received', 'delivered_at'].includes(sort) ? 0 : +a.o.due - +b.o.due) || (a.o.id < b.o.id ? -1 : 1))
  const from = Number(p.get('offset') ?? 0)
  return {
    ids: listed.slice(from, from + Number(p.get('limit') ?? 25)).map((r) => r.o.id),
    total: listed.length,
    view: Object.fromEntries(Object.entries(views).map(([k, f]) => [k, matched.filter(f).length])),
  }
}

beforeAll(() => setStaffZone('Asia/Kolkata'))

const CASES: [string, OrderViewer, Partial<OrdersQuery>][] = [
  ['lead open by due', LEAD, { view: 'open' }],
  ['lead late', LEAD, { view: 'late' }],
  ['lead due soon', LEAD, { view: 'due-soon' }],
  ['lead waiting', LEAD, { view: 'waiting' }],
  ['lead nobody on it', LEAD, { view: 'nobody' }],
  ['lead delivered, due first', LEAD, { view: 'delivered' }],
  ['lead delivered, due last first', LEAD, { view: 'delivered', dir: 'desc' }],
  ['lead all puts sent orders last', LEAD, { view: 'all' }],
  ['lead all, flipped', LEAD, { view: 'all', dir: 'desc' }],
  ['lead newest', LEAD, { view: 'all', sort: 'received', dir: 'desc' }],
  ['lead by client', LEAD, { view: 'all', sort: 'client' }],
  ['lead by stage', LEAD, { view: 'open', sort: 'stage' }],
  ['lead later window', LEAD, { view: 'open', filters: { due: ['later'] } }],
  ['lead today window', LEAD, { view: 'open', filters: { due: ['today'] } }],
  ['lead paused window', LEAD, { view: 'open', filters: { due: ['paused'] } }],
  ['lead one client', LEAD, { view: 'all', filters: { client: ['NTC'] } }],
  ['lead stage upload', LEAD, { view: 'open', filters: { stage: ['upload', 'search'] } }],
  ['lead search by a word of the property', LEAD, { view: 'all', filters: { query: 'ash' } }],
  ['lead search under two characters is ignored', LEAD, { view: 'all', filters: { query: 'c' } }],
  ['lead second page', LEAD, { view: 'all', limit: 3, offset: 3 }],
  ['lead by property', LEAD, { view: 'all', sort: 'property' }],
  ['lead by property, flipped', LEAD, { view: 'all', sort: 'property', dir: 'desc' }],
  ['lead by holder', LEAD, { view: 'open', sort: 'holder' }],
  ['lead recently delivered', LEAD, { view: 'delivered', sort: 'delivered_at', dir: 'desc' }],
  ['lead finished orders by delivery', LEAD, { view: 'all', sort: 'delivered_at', dir: 'desc' }],
  ['lead one county', LEAD, { view: 'open', filters: { county: ['Butler, PA'] } }],
  ['lead waiting with me', LEAD, { view: 'waiting', filters: { with: ['me'] } }],
  ['lead the oldest late order', LEAD, { view: 'late', limit: 1 }],
  ['staff mine now', STAFF, { view: 'mine-now' }],
  ['staff coming to me', STAFF, { view: 'coming' }],
  ['staff finished', STAFF, { view: 'finished' }],
  ['staff waiting', STAFF, { view: 'my-waiting' }],
  ['staff every waiting order', STAFF, { view: 'waiting' }],
  ['staff with me', STAFF, { view: 'mine-now', filters: { with: ['me'] } }],
  ['qc to check', QC, { view: 'to-check' }],
]

describe('the two paths answer the same query the same way', () => {
  for (const [name, viewer, over] of CASES) {
    it(name, () => {
      const q = query(over)
      const seed = seedList(ORDERS, q, ctx(viewer))
      const wire = reference(listParams(q, names), viewer)
      expect(seed.rows.map((o) => o.id)).toEqual(wire.ids)
      expect(seed.total).toBe(wire.total)
      if (q.view !== 'my-waiting') for (const [k, n] of Object.entries(wire.view)) {
        const key = k.replace('_', '-')
        if (key in seed.counts!.view) expect(seed.counts!.view[key], k).toBe(n)
      }
    })
  }
})

describe('the seed rules the server settled', () => {
  it('lets upload belong to RTS, so its holder has it now and nobody before RTS has it coming', () => {
    const gk = orderViewer({ id: 'gk', dep: ['RTS'] }, false)
    expect(ids(gk, query({ view: 'mine-now' }))).toEqual(['F'])
    expect(matchesPill(ORDERS[5]!, 'finished', gk, NOW)).toBe(false)
    expect(matchesPill(ORDERS[5]!, 'coming', gk, NOW)).toBe(false)
    expect(matchesPill(ORDERS[5]!, 'finished', STAFF, NOW)).toBe(true)
    expect(matchesPill(ORDERS[5]!, 'nobody', LEAD, NOW)).toBe(false)
  })

  it('splits today from later at the end of the staff-zone day, not the browser day', () => {
    setStaffZone('Pacific/Kiritimati')
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Kiritimati' })
    const fresh = [order('Z', 'typing', 1, { Typing: 'us' }), order('Y', 'typing', 20, { Typing: 'us' })]
    const out = seedList(fresh, query({ view: 'open', filters: { due: ['today'] } }), ctx(LEAD)).rows.map((o) => o.id)
    expect(out).toEqual(fresh.filter((o) => day.format(o.due) <= day.format(NOW)).map((o) => o.id))
    setStaffZone('Asia/Kolkata')
  })

  it('ignores a search under two characters and trims the rest', () => {
    expect(searchOf({ query: ' a ' })).toBeUndefined()
    expect(searchOf({ query: ' ab ' })).toBe('ab')
  })

  it('counts the views under every filter and each facet under the others', () => {
    const r = seedList(ORDERS, query({ view: 'open', filters: { client: ['NTC'] } }), ctx(LEAD))
    expect(r.counts!.view).toMatchObject({ open: 1, delivered: 1, all: 2 })
    expect(r.counts!.client).toMatchObject({ MGR: 6, NTC: 1 })
    expect(r.total).toBe(1)
  })

  it('leaves the counts out when asked, and pages by cursor or by offset to the same rows', () => {
    const first = seedList(ORDERS, query({ view: 'all', limit: 4, counts: false }), ctx(LEAD))
    expect(first.counts).toBeNull()
    const rest = seedList(ORDERS, query({ view: 'all', limit: 4, after: first.next }), ctx(LEAD))
    expect(rest.rows.map((o) => o.id)).toEqual(seedList(ORDERS, query({ view: 'all', limit: 4, offset: 4 }), ctx(LEAD)).rows.map((o) => o.id))
    expect(seedList(ORDERS, query({ view: 'all', limit: 100 }), ctx(LEAD)).next).toBeNull()
  })
})

describe('what the screens read from the counts', () => {
  it('counts open orders by county and orders by status, for the counties page and the workflow tab', () => {
    const open = seedList(ORDERS, query({ view: 'open', limit: 1, counts: true }), ctx(LEAD)).counts!
    expect(open.county).toEqual({ 'Erie, PA': 2, 'Butler, PA': 2, 'Butler, OH': 1, 'Cambria, PA': 2 })
    expect(open.stage.typing).toBe(2)
    const all = seedList(ORDERS, query({ view: 'all', limit: 1, counts: true }), ctx(LEAD)).counts!
    expect(all.stage.sent).toBe(2)
    expect(all.view).toMatchObject({ all: 10, open: 7, delivered: 2 })
  })

  it('opens Delivered on the most recently delivered order', () => {
    expect(queryOf({}, 'delivered', 25, 0)).toMatchObject({ sort: 'delivered_at', dir: 'desc' })
    expect(queryOf({ sort: 'due' }, 'delivered', 25, 0)).toMatchObject({ sort: 'due', dir: 'asc' })
    expect(ids(LEAD, queryOf({}, 'delivered', 25, 0))).toEqual(['E', 'I'])
    expect(viewOf(queryOf({}, 'delivered', 25, 0), 'open', 25)).toEqual({ pill: 'delivered' } as never)
  })
})

describe('neighbours', () => {
  const q = query({ view: 'all' })
  const list = ids(LEAD, q)

  it('gives the places on either side and the position', () => {
    expect(seedNeighbours(ORDERS, q, list[3]!, ctx(LEAD))).toEqual({ prev: list[2], next: list[4], at: 3, of: list.length })
  })

  it('has no previous at the first and no next at the last', () => {
    expect(seedNeighbours(ORDERS, q, list[0]!, ctx(LEAD)).prev).toBeUndefined()
    expect(seedNeighbours(ORDERS, q, list[list.length - 1]!, ctx(LEAD)).next).toBeUndefined()
  })

  it('reports an order outside the filtered list as not found, with the list size', () => {
    expect(seedNeighbours(ORDERS, query({ view: 'late' }), 'E', ctx(LEAD))).toMatchObject({ at: -1, of: 2 })
  })
})

describe('what goes to the server', () => {
  it('words the view, status codes, ids and paging the way the contract does', () => {
    const q = query({ view: 'due-soon', filters: { stage: ['sq', 'tqc'], client: ['MGR', 'Unknown'], with: ['me'], query: 'abc' }, sort: 'received', dir: 'desc', offset: 50, limit: 25 })
    expect(listParams(q, names).toString()).toBe('view=due_soon&sort=received&dir=desc&q=abc&stage=search_qc&stage=typing_qc&with=me&client=c-mgr&client=Unknown&limit=25&offset=50')
  })

  it('sends a cursor instead of an offset, and asks for no counts on later pages, never more than 100 rows', () => {
    const p = listParams(query({ after: 'abc', counts: false, limit: 500 }), names)
    expect(p.get('after')).toBe('abc')
    expect(p.has('offset')).toBe(false)
    expect(p.get('counts')).toBe('false')
    expect(p.get('limit')).toBe('100')
  })

  it('sends no paging for the neighbours', () => {
    expect(listParams(query({ offset: 25 }), names, false).has('limit')).toBe(false)
  })

  it('reads the counts back in screen terms and drops what it cannot name', () => {
    const w = { view: { due_soon: 3, all: 9 }, stage: { search_qc: 2 }, due: { late: 1 }, with: { me: 1 }, client: { 'c-mgr': 4, 'c-x': 1 }, product: {}, tier: {}, county: {}, state: { PA: 2 }, signal: {} }
    expect(countsFrom(w, names)).toMatchObject({ view: { 'due-soon': 3, all: 9 }, stage: { sq: 2 }, client: { MGR: 4 }, state: { PA: 2 } })
    expect(countsFrom(w, names).client).not.toHaveProperty('c-x')
  })
})

describe('the query and the address', () => {
  const home = 'open'

  it('reads the address into a query and writes the same address back', () => {
    for (const search of [
      {},
      { pill: 'late', sort: 'newest' },
      { pill: 'delivered', p: '4', stage: 'sq|typing', cl: 'MGR|NTC', co: 'Cambria, PA', w: 'me', sig: 'note', q: 'abc' },
      { pill: 'all', sort: 'stage', dir: 'desc' },
      { sort: 'holder' },
    ]) {
      const view = ordersSearch(search)
      const q = queryOf(view, view.pill ?? home, 25, ((Number(view.p) || 1) - 1) * 25)
      expect(viewOf(q, home, 25)).toEqual({ ...view, ...(view.pill === home ? { pill: undefined } : {}) })
    }
  })

  it('takes newest as the received sort, newest first, and the other sorts oldest or A first', () => {
    expect(queryOf({ sort: 'newest' }, 'open', 25, 0)).toMatchObject({ sort: 'received', dir: 'desc' })
    expect(queryOf({ sort: 'client' }, 'open', 25, 0)).toMatchObject({ sort: 'client', dir: 'asc' })
    expect(queryOf({}, 'open', 25, 0)).toMatchObject({ sort: 'due', dir: 'asc', offset: 0 })
  })
})
