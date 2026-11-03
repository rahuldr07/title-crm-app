import { describe, expect, it } from 'vitest'
import { reportWindow } from '@/domain/reports/reportWindow'

describe('the server report window', () => {
  it('sends nothing for the 90-day default, so the server picks its own today', () => {
    expect(reportWindow('90', '2026-08-03')).toEqual({})
  })

  it('counts back from the staff-zone day, inclusive', () => {
    expect(reportWindow('7', '2026-08-03')).toEqual({ since: '2026-07-28', until: '2026-08-03' })
    expect(reportWindow('30', '2026-08-03')).toEqual({ since: '2026-07-05', until: '2026-08-03' })
  })
})
