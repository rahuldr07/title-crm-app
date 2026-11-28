import { describe, expect, it } from 'vitest'
import { attendanceTab } from '@/features/hrms/attendance/attendanceTabs'
import { rosterDay, weekFrom } from '@/domain/attendance/roster'
import { swapClash } from '@/domain/attendance/swapClash'
import { worthAConversation } from '@/features/hrms/attendance/patterns'
import { instalmentStatus } from '@/features/hrms/loans/detail/instalment'
import { currentLeave, decideLeave, fileLeave } from '@/domain/leave/leaveStore'
import { runOf } from '@/domain/payroll/payruns'
import { currentStaff, personById } from '@/domain/people/roster'
import type { Swap } from '@/data/types'
import { must } from './must'

const ASHOK = { id: 'sk', r: 'lead', n: 'Ashok S' }
const runs = () => ({ 'Jul 2026': must(runOf('Jul 2026'), 'July'), 'Jun 2026': must(runOf('Jun 2026'), 'June') })

describe('the Team time tabs', () => {
  it('are four, and an old tab name lands on the tab it was merged into', () => {
    expect(attendanceTab('Patterns')).toBe('Month')
    expect(attendanceTab('By month')).toBe('Month')
    expect(attendanceTab('This month')).toBe('Month')
    expect(attendanceTab('Late logins')).toBe('Late arrivals')
    expect(attendanceTab('Late marks')).toBe('Late arrivals')
    expect(attendanceTab('Approvals')).toBe('Today')
    expect(attendanceTab('Roster')).toBe('Schedule')
    expect(attendanceTab('Schedule')).toBe('Schedule')
    expect(attendanceTab('nonsense')).toBe('Today')
    expect(attendanceTab()).toBe('Today')
  })
})

describe('a day on the roster', () => {
  const uma = () => must(personById('us'), 'Uma')
  it('stays a rest day inside a leave request', () => {
    expect(fileLeave({ id: 'us', r: 'staff' }, { who: 'us', type: 'pl', from: new Date(2026, 7, 8), to: new Date(2026, 7, 10), days: 3, reason: 'x' })).toBeNull()
    expect(decideLeave(ASHOK, must(currentLeave()[0], 'it').id, 'approved')).toBeNull()
    expect(rosterDay(uma(), new Date(2026, 7, 8), []).label).toBe('Leave')
    expect(rosterDay(uma(), new Date(2026, 7, 9), []).label).toBe('Rest')
    expect(rosterDay(uma(), new Date(2026, 7, 15), []).label).toBe('Holiday')
  })

  it('names the flag set on a staff record, every day, as the engine reads it', () => {
    const prasad = must(personById('pd'), 'Prasad')
    expect(rosterDay(prasad, new Date(2026, 7, 4), []).label).toBe('On leave')
    expect(rosterDay(prasad, new Date(2026, 7, 20), []).label).toBe('On leave')
  })

  it('shows an approved swap and leaves a pending one out', () => {
    const swap: Swap = { id: 'S', from: 'us', to: 'sm', d: '08/07/2026', why: 'x', st: 'approved' }
    expect(rosterDay(uma(), new Date(2026, 7, 7), [swap])).toMatchObject({ label: 'Swap', swap })
    expect(rosterDay(uma(), new Date(2026, 7, 7), [{ ...swap, st: 'pending' }]).label).toBe('Working')
  })

  it('runs a week from the day given', () => {
    expect(weekFrom(new Date(2026, 7, 4)).map((d) => d.getDate())).toEqual([4, 5, 6, 7, 8, 9, 10])
  })
})

describe('a swap over approved leave', () => {
  it('says whose leave it lands on', () => {
    expect(swapClash({ from: 'us', to: 'sm', d: '08/21/2026' })).toBe('Uma Sankar is on approved leave that day, so there is no shift to hand over.')
    expect(swapClash({ from: 'sm', to: 'us', d: '08/21/2026' })).toBe('Uma Sankar is on approved leave that day, so cannot take the shift.')
    expect(swapClash({ from: 'us', to: 'sm', d: '08/07/2026' })).toBeNull()
    expect(swapClash({ from: 'us', to: 'sm', d: 'soon' })).toBeNull()
  })
})

describe('absence worth a conversation', () => {
  it('ranks by unpaid days across the months, the open one included', () => {
    const top = worthAConversation(currentStaff(), currentLeave())
    expect(top.length).toBeGreaterThan(0)
    expect(top.every((x, i) => i === 0 || (top[i - 1]?.a.lop ?? 0) >= x.a.lop)).toBe(true)
  })
})

describe('a loan instalment', () => {
  it('is in the run, not paid, while that month’s payroll is open', () => {
    expect(instalmentStatus({ status: 'paid', mn: 'Jul 2026' }, runs())).toEqual(['In the Jul 2026 run, draft', 'b'])
    expect(instalmentStatus({ status: 'paid', mn: 'Jun 2026' }, runs())).toEqual(['Paid', 'v'])
    expect(instalmentStatus({ status: 'due' }, runs())).toEqual(['Due next', 'r'])
  })
})
