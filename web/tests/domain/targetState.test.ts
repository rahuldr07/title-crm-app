import { describe, expect, it } from 'vitest'
import { currentStaff } from '@/domain/people/roster'
import { targetState } from '@/domain/orders/dayLoad'
import { allOrders, orderAsEdited } from '@/domain/orders/orders'
import { targetBreach } from '@/domain/orders/orderWrites'
import { must } from './must'

describe('the picker and the dialog agree on who is at target', () => {
  const order = must(allOrders()[0], 'an order')
  const stage = 'Search'

  it('reads at target exactly where targetBreach refuses', () => {
    const held = orderAsEdited(order).a[stage]
    const people = currentStaff().filter((p) => p.dep.includes(stage) && p.id !== held)
    expect(people.length).toBeGreaterThan(3)
    for (const p of people) expect(targetBreach(order.id, stage, p.id) !== null).toBe(targetState(p).atTarget)
  })

  it('counts open work plus what was given today', () => {
    const p = must(currentStaff().find((x) => x.cap > 0), 'a person')
    const s = targetState(p)
    expect(s.target).toBe(p.cap)
    expect(s.done).toBeGreaterThanOrEqual(p.open)
  })

  it('has someone at target and someone with room, so the test bites', () => {
    const states = currentStaff().filter((p) => p.dep.includes(stage)).map((p) => targetState(p).atTarget)
    expect(states).toContain(true)
    expect(states).toContain(false)
  })
})
