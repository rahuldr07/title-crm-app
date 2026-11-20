import { describe, expect, it } from 'vitest'
import { contactRows, personAccess, tabsFor } from '@/features/configure/people/detail/personDetail'

const person = { mob: '+91 98450 11111', e: 'pd@keystoneabstract.com', addr: '12 MG Road' }
const holding = (...caps: string[]) => (c: string) => caps.includes(c)
const tabs = (viewer: string, can: (c: string) => boolean) => tabsFor(personAccess(viewer, 'pd', can))

describe('the tabs of a person page', () => {
  it('give the person their own work, quality, time and overview, but not their access', () => {
    expect(tabs('pd', holding('own'))).toEqual(['Overview', 'Work', 'Quality', 'Time'])
  })

  it('give a colleague on the same floor nothing of someone else’s record', () => {
    expect(tabs('us', holding('own', 'qc'))).toEqual([])
  })

  it('give a lead the work, quality and time of the people they run, never the personal record or access', () => {
    expect(tabs('sk', holding('own', 'all', 'assign'))).toEqual(['Work', 'Quality', 'Time'])
  })

  it('give someone who manages staff every tab', () => {
    expect(tabs('hw', holding('own', 'all', 'people'))).toEqual(['Overview', 'Work', 'Quality', 'Time', 'Access'])
  })
})

describe('what a colleague may read of someone’s contact details', () => {
  it('keeps the mobile and address for the person or anyone who manages staff', () => {
    expect(contactRows(person, true).map(([k]) => k)).toEqual(['Mobile', 'Email', 'Address'])
  })

  it('shows only the work email to a colleague, as the server does', () => {
    expect(contactRows(person, false)).toEqual([['Email', 'pd@keystoneabstract.com']])
  })
})
