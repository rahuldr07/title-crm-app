import { describe, expect, it } from 'vitest'
import { mayVisit, visibleNav } from '@/domain/auth/permissions'
import { STAFF } from '@/data/people'

const person = (id: string) => {
  const p = STAFF.find((s) => s.id === id)
  if (!p) throw new Error(`No seeded person "${id}"`)
  return p
}

const itemsOf = (id: string) => visibleNav(person(id)).flatMap((g) => g.t)

describe('attendance in the navigation', () => {
  it('offers staff their own attendance as My attendance', () => {
    expect(itemsOf('us').find((t) => t[1] === 'attend')?.[0]).toBe('My attendance')
    expect(mayVisit(person('us'), 'attend')).toBe(true)
  })

  it('keeps the company screen named Attendance for those who see everyone', () => {
    expect(itemsOf('hw').find((t) => t[1] === 'attend')?.[0]).toBe('Attendance')
    expect(itemsOf('sk').find((t) => t[1] === 'attend')?.[0]).toBe('Attendance')
  })
})
