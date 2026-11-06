import { describe, expect, it } from 'vitest'
import { dayLoadOf, heldStages } from '@/domain/orders/dayLoad'
import { allOrders } from '@/domain/orders/orders'
import { personById } from '@/domain/people/roster'
import { iso } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { must } from './must'

describe('what is on a person’s desk', () => {
  it('is what their queue lists, while the carried-in stages count toward the target', () => {
    const uma = must(personById('us'), 'Uma')
    const day = dayLoadOf(uma)
    const queue = heldStages(uma, allOrders(), false, iso(now())).filter((i) => !i.fin)
    expect(day.carried).toBeGreaterThan(0)
    expect(day.onDesk).toBe(queue.length)
    expect(day.onDesk).toBe(day.given - day.done)
    expect(day.load).toBe(day.carried + day.given)
  })

  it('reads zero once everything given is finished', () => {
    const day = dayLoadOf({ id: 'nobody', cap: 10, open: 0 }, [])
    expect(day).toMatchObject({ onDesk: 0, load: 0, room: 10 })
  })
})
