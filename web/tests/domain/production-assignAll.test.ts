import { afterEach, describe, expect, it } from 'vitest'
import { targetRuleOn, toggleRule } from '@/domain/assignment/rules'
import { currentStaff, personById } from '@/domain/people/roster'
import { dayLoadOf } from '@/domain/orders/dayLoad'
import { orderAsEdited, orderById, workingOn } from '@/domain/orders/orders'
import { setAssignments, targetBreaches } from '@/domain/orders/orderWrites'
import { ORDERS } from '@/data/production'
import { must } from './must'

const ADMIN = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }
const order = must(ORDERS.find((o) => !o.a.Typing), 'a seed order with Typing open')
const current = () => orderAsEdited(must(orderById(order.id), 'the order')).a
const room = (id: string) => {
  const p = must(personById(id), id)
  return p.cap - dayLoadOf(p).load
}
const atTarget = () => must(currentStaff().find((p) => p.dep.includes('Typing') && room(p.id) <= 0 && !Object.values(current()).includes(p.id)), 'a typist at target')
const withOne = () => must(currentStaff().find((p) => room(p.id) === 1 && !Object.values(current()).includes(p.id)), 'someone with one stage of room')

afterEach(() => {
  if (!targetRuleOn()) toggleRule(ADMIN, 'r3')
})

describe('Assign all keeps the daily target, as assigning one stage does', () => {
  it('refuses a plan that puts someone past their target, naming them, and changes nothing', () => {
    const p = atTarget()
    const refused = setAssignments(ADMIN, order.id, { ...current(), Typing: p.id })
    expect(refused).toMatch(new RegExp(p.n))
    expect(refused).toMatch(/target/)
    expect(current().Typing).toBeFalsy()
  })

  it('assigns past the target when the assigner overrides it, and records the reason', () => {
    const p = atTarget()
    expect(setAssignments(ADMIN, order.id, { ...current(), Typing: p.id }, { overTarget: true, reason: 'Only typist on this county' })).toBeNull()
    expect(current().Typing).toBe(p.id)
    expect(workingOn(order.id).events.at(-1)?.detail).toMatch(/Only typist on this county/)
  })

  it('counts two stages given to one person in the same plan against their room', () => {
    const p = withOne()
    const breaches = targetBreaches(order.id, { ...current(), Typing: p.id, RTS: p.id })
    expect(breaches.map((b) => b.stage)).toEqual(['RTS'])
    expect(breaches[0]).toMatchObject({ personId: p.id, cap: p.cap })
  })

  it('finds nothing over target while the target rule is off', () => {
    const p = atTarget()
    expect(toggleRule(ADMIN, 'r3')).toBeNull()
    expect(targetBreaches(order.id, { ...current(), Typing: p.id })).toEqual([])
    expect(setAssignments(ADMIN, order.id, { ...current(), Typing: p.id })).toBeNull()
  })
})
