import { describe, expect, it } from 'vitest'
import type { StatusRow } from '@/domain/company/statuses'
import { trackSteps } from '@/features/production/orders/detail/trackSteps'

const rows: StatusRow[] = [
  ['search', ['Lookup', '#111111']],
  ['sq', ['Search QC', '#111111']],
  ['typing', ['Typing', '#111111']],
  ['hold', ['Hold', '#111111']],
  ['wip', ['WIP', '#111111']],
  ['upload', ['Upload', '#111111']],
  ['tqc', ['Typing QC', '#111111']],
  ['rts', ['RTS', '#111111']],
]
const who = (id: string) => `Name ${id}`

describe('trackSteps', () => {
  it('keeps the owner when a status is renamed', () => {
    const steps = trackSteps('sq', false, 'open', rows, { Search: 'u1', 'Search QC': 'u2' }, who)
    expect(steps.map((s) => [s.label, s.state, s.meta])).toEqual([
      ['Lookup', 'done', 'Name u1'],
      ['Search QC', 'now', 'Name u2'],
      ['Typing', 'todo', undefined],
      ['Typing QC', 'todo', undefined],
      ['RTS', 'todo', undefined],
    ])
  })
  it('blocks the current step when late', () => {
    expect(trackSteps('typing', false, 'late', rows, {}, who)[2]?.state).toBe('blocked')
  })
  it('steps through the stages people are given, the same list as People and Assignment', () => {
    expect(trackSteps('search', false, 'open', rows, {}, who).map((s) => s.label)).toEqual(['Lookup', 'Search QC', 'Typing', 'Typing QC', 'RTS'])
  })
  it('reads WIP as still on Search and Upload as every stage done', () => {
    expect(trackSteps('wip', false, 'open', rows, {}, who)[0]).toMatchObject({ state: 'now', meta: 'WIP' })
    expect(trackSteps('upload', false, 'open', rows, {}, who).every((s) => s.state === 'done')).toBe(true)
  })
  it('shows a side status such as Hold on the stage the order paused at', () => {
    const steps = trackSteps('hold', false, 'open', rows, { Search: 'u1', 'Search QC': 'u2' }, who)
    expect(steps[1]).toMatchObject({ state: 'blocked', meta: 'Name u2 · Hold' })
    expect(steps[2]?.state).toBe('todo')
  })
  it('keeps a held order on the stage it left, not the last one with someone on it', () => {
    const steps = trackSteps('hold', false, 'paused', rows, { Search: 'u1', 'Search QC': 'u2', RTS: 'u5' }, who, 'search')
    expect(steps[0]).toMatchObject({ state: 'blocked', meta: 'Name u1 · Hold' })
    expect(steps.slice(1).every((s) => s.state === 'todo')).toBe(true)
  })
})
