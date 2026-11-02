import { describe, expect, it } from 'vitest'
import { now } from '@/shared/lib/clock'
import { dueTone } from '@/shared/lib/due'

const SEED_NOW = now()
const H = 3600000
const at = (h: number) => new Date(SEED_NOW.getTime() + h * H)

describe('dueTone', () => {
  it('is late once the deadline has passed', () => expect(dueTone(at(-6), null, false, SEED_NOW)).toBe('late'))
  it('is soon under four hours', () => expect(dueTone(at(2), null, false, SEED_NOW)).toBe('soon'))
  it('is ok from four hours', () => {
    expect(dueTone(at(5), null, false, SEED_NOW)).toBe('ok')
    expect(dueTone(at(4), null, false, SEED_NOW)).toBe('ok')
  })
  it('is paused while the clock is stopped', () => expect(dueTone(at(-6), undefined, true, SEED_NOW)).toBe('paused'))
  it('is done once sent', () => expect(dueTone(at(-6), at(-7), false, SEED_NOW)).toBe('done'))
})
