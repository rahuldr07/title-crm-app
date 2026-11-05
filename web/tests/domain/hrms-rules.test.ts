import { describe, expect, it } from 'vitest'
import { durationText, parseDuration } from '@/features/hrms/attendance/rules'

describe('an overtime threshold typed as hours and minutes', () => {
  it('reads h:mm', () => {
    expect(parseDuration('9:00')).toBe(540)
    expect(parseDuration('20:30')).toBe(1230)
  })

  it('reads whole and decimal hours', () => {
    expect(parseDuration('9')).toBe(540)
    expect(parseDuration('7.5')).toBe(450)
  })

  it('refuses minutes past 59, negatives and text', () => {
    expect(parseDuration('9:75')).toBeNull()
    expect(parseDuration('-1')).toBeNull()
    expect(parseDuration('nine')).toBeNull()
    expect(parseDuration('')).toBeNull()
  })

  it('writes minutes back as h:mm', () => {
    expect(durationText(540)).toBe('9:00')
    expect(durationText(1230)).toBe('20:30')
    expect(durationText(5)).toBe('0:05')
  })
})
