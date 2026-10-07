import { describe, expect, it } from 'vitest'
import { tierHours } from '@/domain/assignment/sla'

describe('a turnaround tier', () => {
  it('halves the time for priority and quarters it for rush', () => {
    expect(tierHours(48, 'priority')).toBe(24)
    expect(tierHours(48, 'rush')).toBe(12)
  })

  it('never goes below four hours', () => {
    expect(tierHours(12, 'rush')).toBe(4)
    expect(tierHours(6, 'priority')).toBe(4)
  })

  it('never makes an order slower than standard', () => {
    expect(tierHours(3, 'rush')).toBe(3)
  })

  it('leaves standard at the rule’s hours', () => {
    expect(tierHours(24, 'standard')).toBe(24)
  })
})
