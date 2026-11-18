import { describe, expect, it } from 'vitest'
import { curStageOf } from '@/domain/assignment/sla'
import { heldStages } from '@/domain/orders/dayLoad'
import { addOrder, allOrders, nextOrderId, orderAsEdited, orderById, workingOn } from '@/domain/orders/orders'
import { orderState } from '@/domain/orders/orderState'
import { finishStage, setAssignee, setAssignments, setOrderField } from '@/domain/orders/orderWrites'
import { statusRefusal } from '@/domain/orders/statusMoves'
import { iso } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { ORDERS } from '@/data/production'
import { must } from './must'

const ADMIN = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }
const staff = (id: string) => ({ id, r: 'staff', n: id })
const HANDS = { Search: 'us', 'Search QC': 'kb', Typing: 'dk', 'Typing QC': 'md', RTS: 'gk' }

const atSearch = () => {
  const seed = must(ORDERS[0], 'a seed order on Search')
  const id = nextOrderId()
  expect(addOrder(ADMIN, { ...seed, id, recv: now(), due: new Date(now().getTime() - 36e5), a: {} })).toBeNull()
  expect(setAssignments(ADMIN, id, HANDS, { overTarget: true })).toBeNull()
  return id
}
const edited = (id: string) => orderAsEdited(must(orderById(id), 'the order'))
const queueOf = (who: string, id: string) => heldStages({ id: who }, allOrders(), false, iso(now())).filter((i) => i.o.id === id)

describe('an order on Hold', () => {
  it('stays on the stage it was on, so its holder keeps it and the later stages wait', () => {
    const id = atSearch()
    expect(setOrderField(ADMIN, id, 'stt', 'hold', 'Client asked us to wait')).toBeNull()
    expect(curStageOf(edited(id))).toBe('Search')
    expect(queueOf('us', id)).toMatchObject([{ stage: 'Search', fin: false }])
    expect(queueOf('kb', id)).toMatchObject([{ stage: 'Search QC', fin: false }])
  })

  it('cannot be finished while it waits, and only a holder the waiting grid allows takes it off', () => {
    const id = atSearch()
    setOrderField(ADMIN, id, 'stt', 'hold', 'Client asked us to wait')
    expect(finishStage(staff('us'), id)).toMatchObject({ done: false, why: expect.stringMatching(/Hold/) })
    expect(statusRefusal(staff('us'), id, 'search')).toBeNull()
    expect(statusRefusal(staff('kb'), id, 'search')).toMatch(/Hold/)
  })

  it('goes back to the stage it left when it comes off hold', () => {
    const id = atSearch()
    setOrderField(ADMIN, id, 'stt', 'hold', 'Client asked us to wait')
    setOrderField(ADMIN, id, 'stt', 'fee', 'Fee over the cap')
    expect(curStageOf(edited(id))).toBe('Search')
    expect(setOrderField(ADMIN, id, 'stt', 'search')).toBeNull()
    expect(edited(id)).toMatchObject({ stt: 'search' })
    expect(finishStage(staff('us'), id)).toMatchObject({ done: true, to: 'Search QC' })
  })

  it('pauses the clock, so a late order reads as paused rather than late', () => {
    const id = atSearch()
    expect(orderState(edited(id))).toBe('late')
    setOrderField(ADMIN, id, 'stt', 'hold', 'Client asked us to wait')
    expect(orderState(edited(id))).toBe('paused')
  })

  it('keeps the reason on the order’s history', () => {
    const id = atSearch()
    setOrderField(ADMIN, id, 'stt', 'hold', 'Client asked us to wait')
    expect(workingOn(id).events.at(-1)?.detail).toMatch(/Client asked us to wait/)
  })
})

describe('the Doc Req branch', () => {
  it('goes to whoever holds Doc Req, and finishing it returns the order to the stage it left', () => {
    const id = atSearch()
    expect(setAssignee(ADMIN, id, 'Doc Req', 'vs', { overTarget: true })).toBeNull()
    expect(setOrderField(ADMIN, id, 'stt', 'docreq', 'Need the vesting deed')).toBeNull()
    expect(queueOf('vs', id)).toMatchObject([{ stage: 'Doc Req', fin: false }])
    expect(finishStage(staff('us'), id)).toMatchObject({ done: false })
    expect(finishStage(staff('vs'), id)).toMatchObject({ done: true, from: 'Doc Req', to: 'Search' })
    expect(edited(id).stt).toBe('search')
    expect(queueOf('vs', id)).toEqual([])
  })

  it('refuses to finish Doc Req when nobody holds it, naming the fix', () => {
    const id = atSearch()
    setOrderField(ADMIN, id, 'stt', 'docreq', 'Need the vesting deed')
    expect(finishStage(staff('vs'), id)).toMatchObject({ done: false, why: expect.stringMatching(/Doc Req/) })
  })
})

describe('a cancelled order', () => {
  it('leaves every queue, is not anyone’s stage and is not counted as delivered', () => {
    const id = atSearch()
    expect(setOrderField(ADMIN, id, 'stt', 'canc', 'Client withdrew the order')).toBeNull()
    expect(curStageOf(edited(id))).toBeNull()
    expect(queueOf('us', id)).toEqual([])
    expect(queueOf('gk', id)).toEqual([])
    expect(orderState(edited(id))).toBe('canceled')
    expect(edited(id).done).toBeFalsy()
  })
})
