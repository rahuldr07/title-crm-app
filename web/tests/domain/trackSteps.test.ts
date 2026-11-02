import { describe, expect, it } from 'vitest'
import type { StatusRow } from '@/domain/company/statuses'
import { trackSteps } from '@/features/production/orders/detail/trackSteps'

const rows: StatusRow[] = [
  ['search', ['Lookup', '#111111']],
  ['sq', ['Search QC', '#111111']],
  ['typing', ['Typing', '#111111']],
  ['hold', ['Hold', '#111111']],
]
const who = (id: string) => `Name ${id}`

describe('trackSteps', () => {
  it('keeps the owner when a status is renamed', () => {
    const steps = trackSteps('sq', false, 'open', rows, { Search: 'u1', 'Search QC': 'u2' }, who)
    expect(steps.map((s) => [s.label, s.state, s.meta])).toEqual([
      ['Lookup', 'done', 'Name u1'],
      ['Search QC', 'now', 'Name u2'],
      ['Typing', 'todo', undefined],
    ])
  })
  it('blocks the current step when late and shows nothing for a held order', () => {
    expect(trackSteps('typing', false, 'late', rows, {}, who)[2]?.state).toBe('blocked')
    expect(trackSteps('hold', false, 'open', rows, {}, who)).toEqual([])
  })
})
