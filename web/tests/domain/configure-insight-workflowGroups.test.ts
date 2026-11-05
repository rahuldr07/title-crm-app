import { describe, expect, it } from 'vitest'
import { lineGroup, lineDetail } from '@/features/configure/company/workflowGroups'

describe('statuses grouped by where they sit on the line', () => {
  it('puts steps, their parts and the end on the main line, branches apart, and the rest off the line', () => {
    expect(lineGroup({ kind: 'step', n: 1, of: 7 })).toBe('main')
    expect(lineGroup({ kind: 'part', n: 2, stage: 'Search' })).toBe('main')
    expect(lineGroup({ kind: 'end' })).toBe('main')
    expect(lineGroup({ kind: 'branch' })).toBe('branch')
    expect(lineGroup(undefined)).toBe('off')
  })

  it('says only what the group heading does not', () => {
    expect(lineDetail({ kind: 'step', n: 1, of: 7 })).toBe('Step 1 of 7')
    expect(lineDetail({ kind: 'part', n: 2, stage: 'Search' })).toBe('Part of step 2, Search')
    expect(lineDetail({ kind: 'end' })).toBe('The end: delivered')
    expect(lineDetail({ kind: 'branch' })).toBe('')
    expect(lineDetail(undefined)).toBe('')
  })
})
