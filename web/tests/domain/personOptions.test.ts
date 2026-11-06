import { describe, expect, it } from 'vitest'
import { personOptions } from '@/shared/ui/personOptions'
import { currentStaff } from '@/domain/people/roster'
import { allOrders } from '@/domain/orders/orders'

describe('the person picker for a stage', () => {
  it('says someone on approved leave today is on leave, not only those marked away on their record', () => {
    const sn = personOptions(currentStaff(), 'Search QC', '', allOrders()).find((o) => o.v === 'sn')
    expect(sn?.desc).toMatch(/On leave today/)
  })
})
