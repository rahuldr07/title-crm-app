import { describe, expect, it } from 'vitest'
import { whoOf } from '@/domain/auth/menu'
import { personById } from '@/domain/people/roster'
import { sectionsFor } from '@/app/settings'
import { findSections } from '@/app/settingsFind'
import { must } from './must'

const shown = sectionsFor(whoOf(must(personById('hw'), 'Harry')))
const first = (q: string) => findSections(shown, q)[0]

describe('finding a setting', () => {
  it('matches a section by the words people use for it', () => {
    expect(first('leave days')).toBe('leave')
    expect(first('SLA')).toBe('turnaround')
    expect(first('turnaround')).toBe('turnaround')
    expect(first('late')).toBe('attendance')
    expect(first('prices')).toBe('products')
  })

  it('puts a section named by the words before one only described by them', () => {
    expect(findSections(shown, 'holidays')[0]).toBe('holidays')
    expect(findSections(shown, 'leave days')).not.toContain('holidays')
  })

  it('finds nothing for words no section carries, and only the sections shown', () => {
    expect(findSections(shown, 'zebra')).toEqual([])
    expect(findSections(shown.filter((s) => s.id !== 'products'), 'prices')).toEqual([])
  })
})
