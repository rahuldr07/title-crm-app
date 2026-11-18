import { describe, expect, it } from 'vitest'
import { now } from '@/shared/lib/clock'
import { dueTone, leftWhenStopped } from '@/shared/lib/due'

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

describe('leftWhenStopped', () => {
  it('says how much time was left when the clock stopped', () => expect(leftWhenStopped(at(20), at(5.5))).toBe('14h 30m left when it stopped'))
  it('says how late it already was when the clock stopped after the deadline', () => expect(leftWhenStopped(at(1), at(3))).toBe('2h 00m late when it stopped'))
})
