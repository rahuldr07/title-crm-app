import { describe, expect, it } from 'vitest'
import { orderAsEdited, orderById } from '@/domain/orders/orders'
import { setAssignments, setOrderField } from '@/domain/orders/orderWrites'
import { asksReason, boardColumnOf, boardColumns, boardLanes, boardMove, boardRefusal, byDue, moveOnBoard, nobodyOn, retiredRefusal } from '@/features/production/orders/orderBoard'
import { trackSteps } from '@/features/production/orders/detail/trackSteps'
import { filtersOf, orderNeighbours, rememberOrderList, sameSearch, savedSearch, sortOrders } from '@/features/production/orders/ordersView'
import { ordersSearch } from '@/features/production/orders/ordersSearch'
import { ORDERS } from '@/data/production'
import { must } from './must'

const ADMIN = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }
const staff = (id: string) => ({ id, r: 'staff', n: id })
const HANDS = { Search: 'us', 'Search QC': 'kb', Typing: 'dk', 'Typing QC': 'md', RTS: 'gk' }

const at = (stt: string, hands: Record<string, string> = HANDS) => {
  const o = must(ORDERS[0], 'a seed order')
  expect(setAssignments(ADMIN, o.id, hands, { overTarget: true })).toBeNull()
  expect(setOrderField(ADMIN, o.id, 'stt', stt as never)).toBeNull()
  return o.id
}
const edited = (id: string) => orderAsEdited(must(orderById(id), 'the order'))

describe('moving an order on the board', () => {
  it('finishes the stage when the card goes to the next one, as the Finish button does', () => {
    const id = at('search')
    expect(moveOnBoard(staff('us'), id, 'sq')).toBeNull()
    expect(edited(id).stt).toBe('sq')
  })

  it('refuses a move the stage select would refuse, before and at the write', () => {
    const id = at('search')
    expect(boardRefusal(staff('us'), edited(id), 'typing')).toMatch(/Search/)
    expect(moveOnBoard(staff('us'), id, 'typing')).toMatch(/Search/)
    expect(edited(id).stt).toBe('search')
  })

  it('refuses finishing a stage nobody is on, naming it', () => {
    const id = at('sq', { Search: 'us' })
    expect(nobodyOn(edited(id), 'Search QC')).toMatch(/Nobody is on Search QC/)
    expect(boardRefusal(ADMIN, edited(id), 'typing')).toMatch(/assign someone first/)
  })

  it('lets someone who sees every order move it anywhere the select allows', () => {
    const id = at('search')
    expect(moveOnBoard(ADMIN, id, 'hold')).toBeNull()
    expect(edited(id).stt).toBe('hold')
  })

  it('shows every flow column, and a waiting one only when a card is in it', () => {
    const rows = [['search', ['Search', '']], ['hold', ['Hold', '']], ['docreq', ['Doc Req', '']], ['sent', ['Sent', '']]] as never
    expect(boardColumns(rows, ['hold']).map(([k]) => k)).toEqual(['search', 'hold'])
  })

  it('a retired status keeps its column while it holds cards, and takes no new ones', () => {
    const rows = [['search', ['Search', '']], ['hold', ['Hold', '']], ['docreq', ['Doc Req', '']]] as never
    expect(boardColumns(rows, ['hold', 'docreq']).map(([k]) => k)).toEqual(['search', 'hold', 'docreq'])
    expect(boardColumns(rows, ['hold']).map(([k]) => k)).toEqual(['search', 'hold'])
    expect(retiredRefusal({ stt: 'search' }, 'docreq', ['docreq'], 'Doc Req')).toMatch(/Doc Req is retired/)
    expect(retiredRefusal({ stt: 'docreq' }, 'docreq', ['docreq'], 'Doc Req')).toBeNull()
    expect(retiredRefusal({ stt: 'search' }, 'hold', ['docreq'], 'Hold')).toBeNull()
  })

  it('lays the board in two lanes, folding WIP into Search and Upload into RTS', () => {
    const rows = [['search', ['Search', '']], ['wip', ['WIP', '']], ['rts', ['RTS', '']], ['upload', ['Upload', '']], ['hold', ['Hold', '']]] as never
    expect(boardLanes(rows).map((l) => [l.key, l.columns])).toEqual([['work', ['search', 'rts']], ['waiting', ['hold']]])
    expect(boardColumnOf({ stt: 'wip' })).toBe('search')
    expect(boardColumnOf({ stt: 'upload' })).toBe('rts')
  })

  it('asks for the reason only on a drop into a waiting column', () => {
    expect(asksReason({ stt: 'search' }, 'docreq')).toBe(true)
    expect(asksReason({ stt: 'docreq' }, 'docreq')).toBe(false)
    expect(asksReason({ stt: 'search' }, 'sq')).toBe(false)
  })
})

describe('undoing a move on the board', () => {
  const undoOf = (out: ReturnType<typeof boardMove>) => (out && typeof out === 'object' && 'undo' in out ? out.undo : null)

  it('offers Undo for a plain move the mover may reverse, and Undo puts it back', () => {
    const id = at('search')
    const undo = undoOf(boardMove(ADMIN, id, 'hold'))
    expect(undo).not.toBeNull()
    expect(undo?.()).toBeNull()
    expect(edited(id).stt).toBe('search')
  })

  it('offers no Undo once the move finished a stage, as the finished event stays', () => {
    const id = at('search')
    expect(undoOf(boardMove(staff('us'), id, 'sq'))).toBeNull()
    expect(edited(id).stt).toBe('sq')
  })

  it('passes a refusal through', () => {
    const id = at('search')
    expect(boardMove(staff('us'), id, 'typing')).toMatch(/Search/)
  })
})

describe('the orders register', () => {
  it('lists open orders soonest due first and delivered ones after, latest first', () => {
    const o = (due: number, done = false) => ({ due: new Date(due), done })
    expect(byDue([o(3), o(1, true), o(1), o(2, true)]).map((x) => [+x.due, !!x.done])).toEqual([[1, false], [3, false], [2, true], [1, true]])
  })

  it('keeps the view and the page in the address', () => {
    expect(ordersSearch({ view: 'board', p: '3', staff: 'all', x: 'y' })).toEqual({ view: 'board', p: '3' })
  })

  it('keeps the All pill, because the register opens on Open', () => {
    expect(ordersSearch({ pill: 'all', dept: 'all' })).toEqual({ pill: 'all' })
  })

  it('reads an all-digit search as text, because the router parses 41 as a number and merges it over what is validated', () => {
    expect(ordersSearch({ q: 41 })).toEqual({ q: '41' })
    expect(ordersSearch({ q: 41, cl: 7 })).toEqual({ q: '41', cl: '7' })
  })

  it('steps to the next and previous order in the list that was open', () => {
    rememberOrderList(['a', 'b', 'c'], 'me|co')
    expect(orderNeighbours('b', 'me|co')).toEqual({ prev: 'a', next: 'c', at: 1, of: 3 })
    expect(orderNeighbours('a', 'me|co').prev).toBeUndefined()
    expect(orderNeighbours('c', 'me|co').next).toBeUndefined()
    expect(orderNeighbours('z', 'me|co').at).toBe(-1)
    expect(orderNeighbours('b', 'someone|co').at).toBe(-1)
  })

  it('takes the page only as a positive whole number', () => {
    expect(ordersSearch({ p: 3 })).toEqual({ p: '3' })
    for (const p of ['-2', '0', 'abc', '2.5', '', -2, 1.5]) expect(ordersSearch({ p })).toEqual({})
  })

  it('reads old links: their views, the soon window, staff and comma-joined lists', () => {
    expect(ordersSearch({ pill: 'soon' })).toEqual({ pill: 'due-soon' })
    expect(ordersSearch({ pill: 'done' })).toEqual({ pill: 'delivered' })
    expect(ordersSearch({ pill: 'paused' })).toEqual({ pill: 'waiting' })
    expect(ordersSearch({ dw: 'soon' })).toEqual({ pill: 'due-soon' })
    expect(ordersSearch({ staff: 'us', dept: 'Search', due: '2026-08-03' })).toEqual({ w: 'us' })
    expect(ordersSearch({ cl: 'MGR,NTC', stage: 'search,sq', co: 'Cambria, PA' })).toEqual({ cl: 'MGR|NTC', stage: 'search|sq', co: 'Cambria, PA' })
  })

  it('keeps a view by its filters, whatever order they come in', () => {
    const saved = savedSearch({ cl: 'MGR', dw: 'late', peek: '4192254-2', view: 'board', p: '2' })
    expect(saved).toEqual({ cl: 'MGR', dw: 'late' })
    expect(sameSearch(saved, { dw: 'late', cl: 'MGR' })).toBe(true)
    expect(sameSearch(saved, { cl: 'MGR' })).toBe(false)
  })

  it('sorts due first by default, then newest, stage or client', () => {
    const at = (id: string, due: number, recv: number, cl: string, stt: string) => ({ ...must(ORDERS[0], 'a seed order'), id, due: new Date(due), recv: new Date(recv), cl, stt, done: false, a: {} }) as never
    const list = [at('x', 3, 1, 'B', 'typing'), at('y', 1, 3, 'C', 'search'), at('z', 2, 2, 'A', 'sq')]
    expect(sortOrders(list, undefined).map((o: { id: string }) => o.id)).toEqual(['y', 'z', 'x'])
    expect(sortOrders(list, 'newest').map((o: { id: string }) => o.id)).toEqual(['y', 'z', 'x'])
    expect(sortOrders(list, 'client').map((o: { id: string }) => o.id)).toEqual(['z', 'x', 'y'])
    expect(sortOrders(list, 'stage').map((o: { id: string }) => o.id)).toEqual(['y', 'z', 'x'])
  })

  it('reads an old at-my-stage link as With, and the filters from the address', () => {
    expect(ordersSearch({ own: 'us' })).toEqual({ w: 'us' })
    expect(filtersOf({ cl: 'MGR|NTC', co: 'Cambria, PA', dw: 'late' }, 'x')).toEqual({ query: 'x', client: ['MGR', 'NTC'], county: ['Cambria, PA'], due: ['late'] })
  })
})

describe('the order track', () => {
  it('says why the current step is blocked', () => {
    const rows = [['search', ['Search', '#111111']], ['sq', ['Search QC', '#111111']]] as never
    expect(trackSteps('search', false, 'late', rows, {}, (x) => x)[0]?.meta).toBe('late, nobody on it')
  })
})
