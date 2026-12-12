import { describe, expect, it } from 'vitest'
import type { WireCapacityRow } from '@/domain/assignment/assignment.api'
import { canTakeMore } from '@/domain/assignment/loadRows'
import { serverWork } from '@/features/production/dashboard/dashboard'

const person = (id: string, departments: string[], load: number, target: number, available = true): WireCapacityRow => ({
  staff_member_id: id,
  account_id: id,
  name: id,
  departments,
  target,
  load,
  room: target - load,
  available,
})

describe('how much more a department can take', () => {
  it('names the room, a full department, no target and nobody in', () => {
    expect(canTakeMore({ load: 3, target: 5, inn: 2 })).toBe('2 more tasks')
    expect(canTakeMore({ load: 4, target: 5, inn: 2 })).toBe('1 more task')
    expect(canTakeMore({ load: 6, target: 5, inn: 2 })).toBe('Full')
    expect(canTakeMore({ load: 0, target: 0, inn: 1 })).toBe('No target set')
    expect(canTakeMore({ load: 0, target: 5, inn: 0 })).toBe('Nobody available')
  })
})

describe('the server overview workload', () => {
  const name = (code: string) => `Dept ${code}`

  it('keeps the server order, joins people by their first department and counts only those in', () => {
    const cap = {
      day: '2026-12-04',
      people: [person('a', ['typing'], 2, 6), person('b', ['search', 'typing'], 5, 8), person('c', ['search'], 4, 8, false)],
    }
    expect(serverWork([{ code: 'typing', name: 'Typing' }, { code: 'search', name: 'Search' }], cap, name)).toEqual([
      { dept: 'Typing', staff: '1 of 1', work: '2 of 6', room: '4 more tasks' },
      { dept: 'Search', staff: '1 of 2', work: '5 of 8', room: '3 more tasks' },
    ])
  })

  it('shows a department with nobody in it and adds departments and people the server list left out', () => {
    const cap = { day: '2026-12-04', people: [person('a', ['docreq'], 0, 18), person('b', [], 1, 0)] }
    expect(serverWork([{ code: 'rts', name: 'RTS' }], cap, name)).toEqual([
      { dept: 'RTS', staff: '0 of 0', work: '0', room: 'Nobody available' },
      { dept: 'Dept docreq', staff: '1 of 1', work: '0 of 18', room: '18 more tasks' },
      { dept: 'No department', staff: '1 of 1', work: '1', room: 'No target set' },
    ])
  })
})
