import { describe, expect, it } from 'vitest'
import { allOrders, orderAsEdited, orderById, ordersFor } from '@/domain/orders/orders'
import { matchesPill, ownerOf, pillsFor } from '@/domain/orders/ordersFilter'
import { now } from '@/shared/lib/clock'
import { finishStage, setOrderField } from '@/domain/orders/orderWrites'
import { packageDocs, reportOrder } from '@/features/production/commitment/commitment'
import { must } from './must'

const ADMIN = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }
const UMA = { id: 'us', r: 'staff', n: 'Uma Sankar' }
const edited = (id: string) => orderAsEdited(must(orderById(id), 'the order'))
const ready = (id: string) => packageDocs(edited(id)).filter((d) => d.ready).map((d) => d.name)
const LEAD = { id: 'hw', lead: true, qc: false }

describe('the Orders views', () => {
  it('open on Open for a lead, with no charges-to-decide view', () => {
    expect(pillsFor(LEAD).map((p) => p.key)).toEqual(['open', 'late', 'due-soon', 'waiting', 'nobody', 'delivered'])
  })

  it('put every order still moving on Open, and nothing delivered or cancelled', () => {
    expect(matchesPill(edited('4192254-2'), 'late', LEAD, now())).toBe(true)
    expect(matchesPill(edited('4192361-1'), 'waiting', LEAD, now())).toBe(true)
    expect(matchesPill(edited('4192410-1'), 'delivered', LEAD, now())).toBe(true)
    expect(setOrderField(ADMIN, '4192337-1', 'stt', 'canc', 'Client withdrew the order')).toBeNull()
    expect(matchesPill(edited('4192337-1'), 'open', LEAD, now())).toBe(false)
    const open = allOrders().filter((o) => matchesPill(o, 'open', LEAD, now()))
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
