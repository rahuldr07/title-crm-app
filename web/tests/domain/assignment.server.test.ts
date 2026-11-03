import { describe, expect, it } from 'vitest'
import { suggestionsFor } from '@/domain/assignment/suggestions'
import { capacityOptions } from '@/shared/ui/personOptions'
import type { WireCapacityRow } from '@/domain/assignment/assignment.api'

const row = (over: Partial<WireCapacityRow>): WireCapacityRow => ({
  staff_member_id: 's1',
  account_id: 'a1',
  name: 'Asha',
  departments: ['search'],
  target: 10,
  load: 4,
  room: 6,
  available: true,
  ...over,
})

describe('suggestions for a stage', () => {
  it('lists everyone in that department, available first and most room first', () => {
    const list = [
      row({ staff_member_id: 'a', name: 'Asha', room: 2 }),
      row({ staff_member_id: 'b', name: 'Bala', room: 5 }),
      row({ staff_member_id: 'c', name: 'Chitra', departments: ['typing'] }),
      row({ staff_member_id: 'd', name: 'Dev', available: false }),
    ]
    expect(suggestionsFor('search', list).map((p) => p.staff_member_id)).toEqual(['b', 'a', 'd'])
  })

  it('matches QC departments written with spaces', () => {
    expect(suggestionsFor('search_qc', [row({ departments: ['Search QC'] })])).toHaveLength(1)
  })

  it('describes someone away or at target in the picker instead of hiding them', () => {
    const options = capacityOptions([row({ staff_member_id: 'a', available: false }), row({ staff_member_id: 'b', load: 10, room: 0 })], 'search')
    expect(options.map((o) => [o.v, o.desc, o.load])).toEqual([
      ['b', 'At target. Placing them asks for a reason.', { done: 10, target: 10, over: true }],
      ['a', 'On leave or off shift today', { done: 4, target: 10, over: false }],
    ])
  })
})
