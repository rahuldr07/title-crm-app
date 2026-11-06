import { describe, expect, it } from 'vitest'
import { leaveToday } from '@/features/production/my-work/myDay'
import { currentLeave, currentLeaveTypes } from '@/domain/leave/leaveStore'
import { now } from '@/shared/lib/clock'

describe('My work for someone on approved leave today', () => {
  it('names the leave and who approved it, and says nothing for someone at work', () => {
    expect(leaveToday(currentLeave(), currentLeaveTypes(), 'sn', now())).toMatch(/^On leave today \(.+, approved by Ashok S\)$/)
    expect(leaveToday(currentLeave(), currentLeaveTypes(), 'us', now())).toBeNull()
  })
})
