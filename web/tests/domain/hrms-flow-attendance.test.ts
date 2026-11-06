import { describe, expect, it } from 'vitest'
import { decideCorrection, requestCorrection, currentLedger } from '@/domain/attendance/timeclock'
import type { Actor } from '@/domain/auth/permissions'

const UMA: Actor = { id: 'us', r: 'staff' }
const LEAD = { id: 'sk', n: 'Ashok S', r: 'lead' }
const mine = () => currentLedger().corrections.filter((c) => c.who === 'us')

describe('asking to correct a day', () => {
  it('files a pending correction that names what the system recorded', () => {
    expect(requestCorrection(UMA, 'us', '07/31/2026', 'Was at the sub-registrar office from 15:30.')).toBeNull()
    const c = mine()[0]
    expect(c).toMatchObject({ st: 'pending', ask: 'Was at the sub-registrar office from 15:30.', was: 'Checked in at 16:40 IST' })
    expect(decideCorrection(LEAD, c?.id ?? '', 'approved')).toBeNull()
    expect(mine()[0]?.st).toBe('approved')
    const late = currentLedger().late.find((x) => x.who === 'us' && x.at === '16:40')
    expect(late).toMatchObject({ waived: true, why: 'Corrected: Was at the sub-registrar office from 15:30.' })
  })

  it('leaves the late mark standing when the correction is declined', () => {
    expect(requestCorrection(UMA, 'us', '07/31/2026', 'Traffic')).toBeNull()
    expect(decideCorrection(LEAD, mine()[0]?.id ?? '', 'rejected')).toBeNull()
    expect(currentLedger().late.find((x) => x.who === 'us' && x.at === '16:40')?.waived).toBe(false)
  })

  it('is for your own day, one open request a day, not the future, and needs what happened', () => {
    expect(requestCorrection(UMA, 'sm', '07/31/2026', 'x')).toBe('A correction is asked for by the person whose day it is.')
    expect(requestCorrection(UMA, 'us', '08/10/2026', 'x')).toBe('That day has not happened yet.')
    expect(requestCorrection(UMA, 'us', '07/30/2026', '  ')).toBe('Say what really happened that day.')
    expect(requestCorrection(UMA, 'us', '31-07', 'x')).toMatch(/^Write the day as/)
    expect(requestCorrection(UMA, 'us', '07/30/2026', 'Forgot to punch')).toBeNull()
    expect(requestCorrection(UMA, 'us', '07/30/2026', 'Again')).toBe('You already asked to correct 07/30/2026. Wait for that decision.')
  })
})
