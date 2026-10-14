import { describe, expect, it } from 'vitest'
import { suggestionsFor } from '@/domain/assignment/suggestions'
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
  it('offers only available people in that department, most room first', () => {
    const list = [
      row({ staff_member_id: 'a', name: 'Asha', room: 2 }),
      row({ staff_member_id: 'b', name: 'Bala', room: 5 }),
      row({ staff_member_id: 'c', name: 'Chitra', departments: ['typing'] }),
      row({ staff_member_id: 'd', name: 'Dev', available: false }),
    ]
    expect(suggestionsFor('search', list).map((p) => p.staff_member_id)).toEqual(['b', 'a'])
  })

  it('matches QC departments written with spaces', () => {
    expect(suggestionsFor('search_qc', [row({ departments: ['Search QC'] })])).toHaveLength(1)
  })
})
