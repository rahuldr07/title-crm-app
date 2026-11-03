import { describe, expect, it } from 'vitest'
import { runSteps } from '@/features/hrms/payroll/runSteps'

describe('the pay run steps', () => {
  it('marks what is done, what is now and what is still to come', () => {
    expect(runSteps(2).map((s) => s.state)).toEqual(['done', 'done', 'now', 'todo', 'todo'])
  })
  it('has every step done once the run is published', () => {
    expect(runSteps(5).every((s) => s.state === 'done')).toBe(true)
  })
  it('names each step and says what it is', () => {
    const [first] = runSteps(0)
    expect(first).toMatchObject({ label: 'Attendance', state: 'now' })
    expect(first?.meta).toContain('unpaid days')
  })
})
