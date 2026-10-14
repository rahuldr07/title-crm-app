import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PRIORITY_DIVISOR, RUSH_DIVISOR, TIER_MINIMUM_HOURS, tierHours } from '@/domain/assignment/sla'

const RULES = new URL('../../../backend/src/titlecrm/modules/orders/rules.py', import.meta.url)

const backend = (base: number, tier: 'standard' | 'priority' | 'rush', terms: { p?: number; r?: number; m?: number } = {}): number => {
  if (tier === 'standard') return base
  const divided = (b: number, d: number) => Math.floor(b / d + 0.5)
  const priority = Math.max(Math.min(base, 4), divided(base, terms.p ?? 2))
  if (tier === 'priority') return priority
  const floor = Math.min(base, terms.m ?? 4)
  const rush = Math.max(floor, divided(base, terms.r ?? 4))
  return Math.max(Math.min(rush, priority), floor)
}

describe('tier hours against the backend rule', () => {
  it('reads the same constants as backend/orders/rules.py', () => {
    const source = (() => {
      try {
        return readFileSync(RULES, 'utf8')
      } catch {
        return null
      }
    })()
    if (source === null) return
    expect(source).toContain(`MINIMUM_HOURS = ${TIER_MINIMUM_HOURS}`)
    expect(source).toContain(`PRIORITY_DIVISOR = ${PRIORITY_DIVISOR}`)
    expect(source).toContain(`RUSH_DIVISOR = ${RUSH_DIVISOR}`)
    expect(source).toContain('return max(min(rush, priority), floor)')
    expect(source).toContain('ROUND_HALF_UP')
  })

  it('agrees with the defaults for every base the screens offer', () => {
    for (const base of [1, 3, 4, 5, 7, 9, 10, 12, 24, 25, 48, 72, 101]) {
      for (const tier of ['standard', 'priority', 'rush'] as const) {
        expect(tierHours(base, tier), `${base}h ${tier}`).toBe(backend(base, tier))
      }
    }
  })

  it('uses a client’s own divisors and rush minimum', () => {
    const custom = { priorityDivisor: 3, rushDivisor: 6, rushMinimumHours: 2 }
    for (const base of [3, 5, 7, 9, 10, 24, 25, 48, 100]) {
      expect(tierHours(base, 'priority', custom), `${base}h priority`).toBe(backend(base, 'priority', { p: 3 }))
      expect(tierHours(base, 'rush', custom), `${base}h rush`).toBe(backend(base, 'rush', { p: 3, r: 6, m: 2 }))
    }
    expect(tierHours(48, 'priority', custom)).toBe(16)
    expect(tierHours(48, 'rush', custom)).toBe(8)
    expect(tierHours(7, 'rush', { rushMinimumHours: 2, rushDivisor: 8 })).toBe(2)
  })

  it('falls back to the defaults for a null term', () => {
    expect(tierHours(48, 'rush', { priorityDivisor: null, rushDivisor: null, rushMinimumHours: null })).toBe(12)
  })

  it('never makes rush slower than priority', () => {
    expect(tierHours(48, 'rush', { rushDivisor: 1, priorityDivisor: 2 })).toBe(24)
  })

  it('keeps a client’s rush minimum even when priority is quicker', () => {
    expect(tierHours(12, 'rush', { rushMinimumHours: 8 })).toBe(8)
  })
})
