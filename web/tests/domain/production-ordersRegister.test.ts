import { describe, expect, it } from 'vitest'
import { allOrders, orderAsEdited, orderById, ordersFor } from '@/domain/orders/orders'
import { DEFAULT_PILL, ORDER_PILLS, ownerOf, pillKeys, viewOk, type OrdersFilter } from '@/domain/orders/ordersFilter'
import { finishStage, setOrderField } from '@/domain/orders/orderWrites'
import { packageDocs, reportOrder } from '@/features/production/commitment/commitment'
import { must } from './must'

const ADMIN = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }
const UMA = { id: 'us', r: 'staff', n: 'Uma Sankar' }
const edited = (id: string) => orderAsEdited(must(orderById(id), 'the order'))
const ready = (id: string) => packageDocs(edited(id)).filter((d) => d.ready).map((d) => d.name)
const filter = (pill: string): OrdersFilter => ({ stages: [], clients: [], products: [], dept: 'all', staff: 'all', due: 'all', county: 'all', window: 'all', owner: 'all', pill, query: '' })

describe('the Orders pills', () => {
  it('open on Open, with Paused and Cancelled after All', () => {
    expect(DEFAULT_PILL).toBe('open')
    expect(ORDER_PILLS.map(([k]) => k)).toEqual(['open', 'late', 'soon', 'done', 'all', 'paused', 'canceled'])
  })

  it('count every order still moving as Open, late, due soon or paused, and nothing delivered or cancelled', () => {
    expect(pillKeys(edited('4192254-2'))).toEqual(['open', 'late'])
    expect(pillKeys(edited('4192361-1'))).toEqual(['open', 'paused'])
    expect(pillKeys(edited('4192410-1'))).toEqual(['done'])
    expect(setOrderField(ADMIN, '4192337-1', 'stt', 'canc', 'Client withdrew the order')).toBeNull()
    expect(pillKeys(edited('4192337-1'))).toEqual(['canceled'])
    const open = allOrders().filter((o) => viewOk(o, filter('open')))
    expect(open.some((o) => o.done || o.stt === 'canc')).toBe(false)
    expect(open.length).toBe(allOrders().filter((o) => !o.done && o.stt !== 'canc').length)
  })
})

describe('the commitment report’s documents', () => {
  it('are not ready on an order nobody has searched', () => {
    expect(ready('4192254-2')).toEqual([])
  })

  it('become ready as the stage that produces them is finished', () => {
    expect(ready('4192345-1')).toEqual(['Search package', 'Vesting deed', 'Open mortgages', 'Judgment and lien report'])
    expect(finishStage(ADMIN, '4192345-1')).toMatchObject({ done: true })
    expect(ready('4192345-1')).toContain('Tax status')
    expect(ready('4192410-1')).toHaveLength(6)
  })

  it('are none on a cancelled order', () => {
    expect(setOrderField(ADMIN, '4192345-1', 'stt', 'canc', 'Client withdrew the order')).toBeNull()
    expect(ready('4192345-1')).toEqual([])
    expect(packageDocs(edited('4192345-1')).every((d) => d.cancelled)).toBe(true)
  })

  it('open a staff member on an order at their own stage, not someone else’s', () => {
    const mine = ordersFor(UMA, allOrders())
    expect(mine.some((o) => ownerOf(o) !== UMA.id)).toBe(true)
    expect(ownerOf(must(reportOrder(mine, UMA, undefined), 'an order'))).toBe(UMA.id)
    expect(reportOrder(mine, UMA, '4192033-2')?.id).toBe('4192033-2')
  })
})
