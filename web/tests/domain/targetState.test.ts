import { afterEach, describe, expect, it } from 'vitest'
import { currentRules, targetRuleOn, toggleRule } from '@/domain/assignment/rules'
import { currentStaff } from '@/domain/people/roster'
import { targetState } from '@/domain/orders/dayLoad'
import { allOrders, orderAsEdited } from '@/domain/orders/orders'
import { targetBreach } from '@/domain/orders/orderWrites'
import { personOptions } from '@/shared/ui/personOptions'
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

describe('the picker obeys the company’s target rule', () => {
  const admin = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }
  const order = must(allOrders()[0], 'an order')
  const stage = 'Search'
  const full = () => {
    const held = orderAsEdited(order).a[stage]
    return must(currentStaff().find((p) => p.dep.includes(stage) && p.id !== held && targetState(p).atTarget), 'someone at target')
  }

  afterEach(() => {
    if (!targetRuleOn()) toggleRule(admin, 'r3')
  })

  it('stops calling anyone at target once the rule is off, as the write does', () => {
    const p = full()
    expect(targetBreach(order.id, stage, p.id)).not.toBeNull()
    expect(toggleRule(admin, 'r3')).toBeNull()
    expect(currentRules().find((r) => r.id === 'r3')?.on).toBe(false)
    expect(targetState(p).atTarget).toBe(false)
    expect(targetBreach(order.id, stage, p.id)).toBeNull()
  })
})

describe('the picker keeps people who are away selectable', () => {
  it('lists someone on leave or off shift, enabled, with the reason', () => {
    const away = currentStaff().filter((p) => p.avail !== 'ok' && p.dep.includes('Search'))
    expect(away.length).toBeGreaterThan(0)
    const options = personOptions(currentStaff(), 'Search', '', allOrders())
    for (const p of away) {
      const o = must(options.find((x) => x.v === p.id), p.n)
      expect(o.disabled).toBeUndefined()
      expect(o.desc).toContain(p.avail === 'leave' ? 'On leave today' : 'Off shift today')
    }
  })
})
