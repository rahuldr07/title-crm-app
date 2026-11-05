import { describe, expect, it } from 'vitest'
import { capacityWarn, thinDepartments } from '@/features/insight/reports/work/workload'

describe('capacity on the department report', () => {
  it('is a normal working state up to 100%, and red only past it or with stages nobody could take', () => {
    expect(capacityWarn(95, 0)).toBeUndefined()
    expect(capacityWarn(100, 0)).toBeUndefined()
    expect(capacityWarn(101, 0)).toBe('bad')
    expect(capacityWarn(40, 2)).toBe('bad')
  })
})

describe('departments one absence away from stopping', () => {
  it('counts only departments the engine assigns, never a branch raised by hand', () => {
    const rows = [
      { d: 'Search', auto: true, avail: 1 },
      { d: 'Typing', auto: true, avail: 4 },
      { d: 'Doc Req', auto: false, avail: 0 },
    ]
    expect(thinDepartments(rows).map((x) => x.d)).toEqual(['Search'])
  })
})
