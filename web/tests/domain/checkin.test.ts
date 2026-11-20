import { describe, expect, it } from 'vitest'
import { clockAt, clockedState, fromMark, fromPunches, greeting, notIn, shiftDone, shiftRule, span } from '@/domain/attendance/checkin'
import { elapsed, lateBy, restCheck, worked } from '@/domain/attendance/workingDay'
import { currentTimeRules } from '@/domain/attendance/timeRules'
import type { DayMark } from '@/data/types'

const US = shiftRule('15:30', '00:30', 10)
const at = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
const mark = (m: Partial<DayMark>): DayMark => ({ in: '15:31', out: null, late: 0, shift: 'us', where: 'Office', inside: true, acc: null, ...m })

describe('the check-in card before a check-in', () => {
  it('reads the US shift as nine hours that end after midnight', () => {
    expect(US).toEqual({ start: 930, length: 540, grace: 10 })
    expect(clockAt(US.start + US.grace)).toBe('15:40')
  })

  it('counts down to the shift, across midnight too', () => {
    expect(notIn(US, at('15:18'))).toEqual({ kind: 'before', startsIn: 12 })
    expect(notIn(US, at('03:00'))).toEqual({ kind: 'before', startsIn: 750 })
    expect(notIn(US, at('00:45'))).toEqual({ kind: 'before', startsIn: 885 })
    expect(notIn(US, at('15:30'))).toEqual({ kind: 'before', startsIn: 0 })
  })

  it('marks late only past the grace the rules give, and until the shift ends', () => {
    expect(notIn(US, at('15:38'))).toEqual({ kind: 'late', late: 8, marked: false })
    expect(notIn(US, at('15:48'))).toEqual({ kind: 'late', late: 18, marked: true })
    expect(notIn(US, at('00:10'))).toEqual({ kind: 'late', late: 520, marked: true })
  })

  it('says the minutes and the greeting plainly', () => {
    expect(span(12)).toBe('12 min')
    expect(span(750)).toBe('12h 30m')
    expect([greeting(3), greeting(15), greeting(20)]).toEqual(['Good morning', 'Good afternoon', 'Good evening'])
  })
})

describe('the check-in card once checked in', () => {
  it('counts worked time past midnight, less the breaks', () => {
    expect(clockedState(fromMark(mark({ breakMins: 12 }), '00:10'))).toEqual({ kind: 'working', worked: 507, breaks: 12 })
  })

  it('pauses the clock on a break that crosses midnight', () => {
    const m = mark({ breakIn: '23:55', breakOut: null, breakMins: 12 })
    expect(clockedState(fromMark(m, '00:04'))).toEqual({ kind: 'break', worked: 492, breakFor: 9 })
  })

  it('closes the day at the check-out after midnight', () => {
    expect(clockedState(fromMark(mark({ out: '00:29', breakMins: 38 }), '03:00'))).toEqual({ kind: 'done', worked: 500, breaks: 38 })
  })

  it('reads breaks as the gaps between server punches', () => {
    const p = (direction: 'in' | 'out', t: string) => ({ direction, punched_at: t })
    const punches = [p('out', '2026-08-03T19:00:00Z'), p('in', '2026-08-03T10:01:00Z'), p('in', '2026-08-03T19:12:00Z')]
    expect(clockedState(fromPunches(punches, Date.parse('2026-08-03T19:30:00Z'))!)).toEqual({ kind: 'working', worked: 557, breaks: 12 })
    expect(clockedState(fromPunches([...punches, p('out', '2026-08-03T19:59:00Z')], Date.parse('2026-08-03T21:30:00Z'))!)).toEqual({ kind: 'done', worked: 586, breaks: 12 })
    expect(fromPunches([], 0)).toBeNull()
  })

  it('fills the shift bar from its start, empty before it and full after it', () => {
    expect(shiftDone(US, at('20:00'))).toBe(0.5)
    expect(shiftDone(US, at('15:20'))).toBe(0)
    expect(shiftDone(US, at('01:00'))).toBe(1)
  })
})

describe('the seed time clock across midnight', () => {
  it('counts the minutes from a late shift into the next day', () => {
    expect(elapsed('23:55', '00:04')).toBe(9)
    expect(worked(mark({ out: '00:29' }))).toBe(538)
    expect(restCheck(mark({ breakMins: 30 }), '00:10')?.ok).toBe(true)
  })

  it('marks a check-in after midnight late and an early one on time', () => {
    const us = { k: 'us', n: 'US shift', from: '15:30', to: '00:30', c: 'b' as const, d: '' }
    expect(lateBy('00:10', us)).toBe(520)
    expect(lateBy('15:20', us)).toBe(0)
    expect(lateBy('15:30', us)).toBe(0)
    expect(lateBy(`15:${30 + currentTimeRules().lateGraceMins + 1}`, us)).toBe(currentTimeRules().lateGraceMins + 1)
  })
})
