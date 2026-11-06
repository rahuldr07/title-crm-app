import { describe, expect, it } from 'vitest'
import { attendanceTab } from '@/features/hrms/attendance/attendanceTabs'
import { rosterDay, weekFrom } from '@/features/hrms/attendance/roster'
import { swapClash } from '@/features/hrms/attendance/swapClash'
import { worthAConversation } from '@/features/hrms/attendance/patterns'
import { balanceLine, noticeText } from '@/features/hrms/leave/leaveText'
import { instalmentStatus } from '@/features/hrms/loans/detail/instalment'
import { inStage, oldestFirst } from '@/features/hrms/recruitment/hiring'
import { currentLeave, decideLeave, fileLeave } from '@/domain/leave/leaveStore'
import { runOf } from '@/domain/payroll/payruns'
import { currentStaff, personById } from '@/domain/people/roster'
import { now } from '@/shared/lib/clock'
import type { Swap } from '@/data/types'
import { must } from './must'

const ASHOK = { id: 'sk', r: 'lead', n: 'Ashok S' }
const runs = () => ({ 'Jul 2026': must(runOf('Jul 2026'), 'July'), 'Jun 2026': must(runOf('Jun 2026'), 'June') })

describe('the attendance tabs', () => {
  it('are five, and the old tab names land on the tab they were merged into', () => {
    expect(attendanceTab('Patterns')).toBe('By month')
    expect(attendanceTab('How it works')).toBe('Rules and sites')
    expect(attendanceTab('Rules')).toBe('Rules and sites')
    expect(attendanceTab('Late logins')).toBe('Late logins')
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
    expect(rosterDay(prasad, new Date(2026, 7, 4), []).label).toBe('Unavailable')
    expect(rosterDay(prasad, new Date(2026, 7, 20), []).label).toBe('Unavailable')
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

describe('leave wording', () => {
  it('calls a past start backdated, never negative notice', () => {
    expect(noticeText(-7)).toBe('Backdated 7 days')
    expect(noticeText(-1)).toBe('Backdated 1 day')
    expect(noticeText(0)).toBe('starting today')
    expect(noticeText(2)).toBe('2 days notice')
  })

  it('says booked for approved leave that has not started, and what went beyond the balance', () => {
    const b = { earned: 5, taken: 8, pending: 0, left: 0, annual: 8 }
    const mine = [
      { id: 'a', who: 'us', type: 'cl', from: new Date(2026, 6, 6), to: new Date(2026, 6, 6), days: 1, st: 'approved' as const, reason: '', by: null, at: null },
      { id: 'b', who: 'us', type: 'cl', from: new Date(2026, 7, 5), to: new Date(2026, 7, 11), days: 7, st: 'approved' as const, reason: '', by: null, at: null, overBalance: 3 },
    ]
    expect(balanceLine(b, { k: 'cl', annual: 8 }, mine, now())).toBe('1 taken · 7 booked of 5 earned · 3 beyond it, unpaid')
    expect(balanceLine({ ...b, taken: 1 }, { k: 'cl', annual: 8 }, mine.slice(0, 1), now())).toBe('1 taken of 5 earned')
  })
})

describe('a loan instalment', () => {
  it('is in the run, not paid, while that month’s payroll is open', () => {
    expect(instalmentStatus({ status: 'paid', mn: 'Jul 2026' }, runs())).toEqual(['In the Jul 2026 run, draft', 'b'])
    expect(instalmentStatus({ status: 'paid', mn: 'Jun 2026' }, runs())).toEqual(['Paid', 'v'])
    expect(instalmentStatus({ status: 'due' }, runs())).toEqual(['Due next', 'r'])
  })
})

describe('days in stage on the hiring board', () => {
  it('counts from the move, or says how long ago they applied when no move is on record', () => {
    const c = { id: 'C1', at: new Date(2026, 6, 20), stage: 'Offer' as const }
    expect(inStage(c, {})).toBe('Applied 14d ago')
    expect(inStage(c, { C1: new Date(2026, 6, 31) })).toBe('3d in Offer')
    expect(inStage({ ...c, stage: 'Applied' }, {})).toBe('14d in Applied')
    expect(inStage({ ...c, at: new Date(2026, 7, 3) }, {})).toBe('In Offer since today')
    expect(inStage(c, { C1: new Date(2026, 7, 3, 9) })).toBe('In Offer since today')
  })

  it('puts the longest waiting first', () => {
    const a = { id: 'A', at: new Date(2026, 6, 25) }
    const b = { id: 'B', at: new Date(2026, 6, 20) }
    expect(oldestFirst([a, b], {}).map((x) => x.id)).toEqual(['B', 'A'])
    expect(oldestFirst([a, b], { B: new Date(2026, 6, 30) }).map((x) => x.id)).toEqual(['A', 'B'])
  })
})
