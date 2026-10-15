import { afterEach, describe, expect, it } from 'vitest'
import { istClock, istDay, setStaffZone, zoneLabel } from '@/shared/lib/ist'

afterEach(() => setStaffZone('Asia/Kolkata'))

describe('staff time', () => {
  it('formats in the company zone', () => {
    const at = new Date('2026-10-12T20:00:00Z')
    expect([istDay(at), istClock(at), zoneLabel()]).toEqual(['2026-10-13', '1:30 AM', 'IST'])
    setStaffZone('UTC')
    expect([istDay(at), istClock(at), zoneLabel()]).toEqual(['2026-10-12', '8:00 PM', 'UTC'])
  })
})
