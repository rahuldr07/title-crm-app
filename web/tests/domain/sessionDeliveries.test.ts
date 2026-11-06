import { describe, expect, it } from 'vitest'
import { sessionDeliveries } from '@/domain/orders/deliveries'
import { addOrder, nextOrderId } from '@/domain/orders/orders'
import { finishStage, setAssignments } from '@/domain/orders/orderWrites'
import { markRated } from '@/domain/orders/ratings'
import { now } from '@/shared/lib/clock'
import { ORDERS } from '@/data/production'
import { must } from './must'

const ADMIN = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }
const HANDS = { Search: 'us', 'Search QC': 'kb', Typing: 'dk', 'Typing QC': 'md', RTS: 'gk' }
const score = (who: string) => ({ who, scores: { acc: 5, comp: 5, fmt: 5 }, comment: '' })

describe('an order sent on screen', () => {
  it('joins the delivery history the turnaround and timing views read, with who worked each stage', () => {
    const seed = must(ORDERS[0], 'a seed order')
    const id = nextOrderId()
    expect(addOrder(ADMIN, { ...seed, id, recv: now(), due: new Date(now().getTime() + 24 * 36e5), a: {} })).toBeNull()
    expect(setAssignments(ADMIN, id, HANDS, { overTarget: true })).toBeNull()
    expect(sessionDeliveries()).toEqual([])
    markRated(ADMIN, id, { Search: score('us'), Typing: score('dk') })
    for (let i = 0; i < 5; i++) expect(finishStage(ADMIN, id)).toMatchObject({ done: true })
    expect(sessionDeliveries()).toEqual([
      expect.objectContaining({
        id,
        cl: seed.cl,
        pr: seed.pr,
        late: false,
        hrs: 0,
        by: HANDS,
        byName: expect.objectContaining({ Search: 'Uma Sankar', RTS: 'Gowthami K' }),
        st: { Search: 0, 'Search QC': 0, Typing: 0, 'Typing QC': 0, RTS: 0 },
      }),
    ])
  })
})
