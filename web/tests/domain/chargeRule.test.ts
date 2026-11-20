import { describe, expect, it } from 'vitest'
import { chargeRefusal, mayAddCharge, mayRemoveCharge } from '@/domain/orders/chargeRule'

const none = { pricing: false, moves: false, holds: false }

describe('who may add and remove a charge', () => {
  it('lets the stage holder, a mover or pricing add one, and nobody else', () => {
    expect(mayAddCharge(none)).toBe(false)
    expect(mayAddCharge({ ...none, holds: true })).toBe(true)
    expect(mayAddCharge({ ...none, moves: true })).toBe(true)
    expect(mayAddCharge({ ...none, pricing: true })).toBe(true)
    expect(chargeRefusal(none)).toMatch(/holds the stage/)
    expect(chargeRefusal({ ...none, holds: true })).toBeNull()
  })

  it('lets only the recorder remove a charge unless pricing', () => {
    expect(mayRemoveCharge(false, 'a', 'a')).toBe(true)
    expect(mayRemoveCharge(false, 'a', 'b')).toBe(false)
    expect(mayRemoveCharge(false, 'a', null)).toBe(false)
    expect(mayRemoveCharge(true, 'a', 'b')).toBe(true)
  })
})
