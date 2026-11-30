import { describe, expect, it } from 'vitest'
import { requestCorrection, requestSwap } from '@/domain/attendance/timeclock'
import { askOff, currentAsks, setAsk } from '@/domain/company/asks'
import { fileLeave } from '@/domain/leave/leaveStore'
import { requestLoan } from '@/domain/loans/loanStore'
import { fileClaim } from '@/domain/payroll/claims'
import { claimOvertime } from '@/domain/payroll/overtime'
import { currentStaff } from '@/domain/people/roster'

const admin = () => currentStaff().find((p) => p.r === 'admin')!
const staff = () => currentStaff().find((p) => p.r !== 'admin' && p.r !== 'lead' && p.active !== false)!

describe('what staff can ask for', () => {
  it('starts with every request on', () => {
    expect(Object.values(currentAsks()).every(Boolean)).toBe(true)
    expect(askOff('leave')).toBeNull()
  })

  it('is changed only by someone who manages people', () => {
    expect(setAsk(staff(), 'leave', false)).toMatch(/Changing what staff can ask for/)
    expect(currentAsks().leave).toBe(true)
    expect(setAsk(admin(), 'leave', false)).toBeNull()
    expect(currentAsks().leave).toBe(false)
  })

  it('refuses each request at its write while it is off', () => {
    const me = staff()
    const other = currentStaff().find((p) => p.id !== me.id)!
    for (const kind of ['leave', 'fix', 'ot', 'swap', 'adv', 'loan', 'claim'] as const) setAsk(admin(), kind, false)
    expect(fileLeave(me, { who: me.id, t: 'cl', from: '08/10/2026', to: '08/10/2026', days: 1, why: '' } as never)).toMatch(/turned off leave requests/)
    expect(requestCorrection(me, me.id, '08/01/2026', 'Forgot to check out')).toMatch(/turned off punch corrections/)
    expect(claimOvertime(me, me.id, '08/01/2026', 60, 'Late order')).toMatch(/turned off overtime claims/)
    expect(requestSwap(me, me.id, other.id, '08/07/2026', 'Family')).toMatch(/turned off shift swaps/)
    expect(requestLoan(me, { who: me.id, kind: 'advance', amt: 1000 } as never)).toMatchObject({ ok: false, why: expect.stringMatching(/turned off salary advances/) })
    expect(requestLoan(me, { who: me.id, kind: 'loan', amt: 1000 } as never)).toMatchObject({ ok: false, why: expect.stringMatching(/turned off loan requests/) })
    expect(fileClaim(me, me.id, { what: 'Courier', amt: 200 }).refused).toMatch(/turned off expense claims/)
  })

  it('lets a request through again once it is back on', () => {
    setAsk(admin(), 'claim', false)
    setAsk(admin(), 'claim', true)
    const me = staff()
    expect(fileClaim(me, me.id, { what: 'Courier', amt: 200 }).refused).toBeNull()
  })
})
