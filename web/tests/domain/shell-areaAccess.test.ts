import { describe, expect, it } from 'vitest'
import { areaAccess, areaCell, cellText, heldRoles } from '@/domain/auth/areaAccess'
import { can, roleGrants, roleOf, type Actor } from '@/domain/auth/permissions'
import { setSecondRole } from '@/domain/auth/roles'
import { personById } from '@/domain/people/roster'
import { must } from './must'

const OWNER: Actor = { id: 'hw', r: 'admin' }
const uma = () => must(personById('us'), 'Uma')

describe('the Roles matrix says which actions a role has and whose records', () => {
  it('marks a department scope as working across the whole company, as the Lead really does', () => {
    const cell = areaCell(roleGrants(roleOf('lead')), 'orders')
    expect(cell).toEqual({ text: 'View, Edit, Export, 3 more · their department', words: 'View, Edit, Export, 3 more', scope: 'Their department', wide: true })
    expect(cellText(cell)).toBe('View, Edit, Export, 3 more · their department (whole company today)')
    expect(can({ id: 'sk', r: 'lead' }, 'all')).toBe(true)
  })

  it('leaves an own or company scope as it is, and a missing area as a dash', () => {
    expect(areaCell(roleGrants(roleOf('staff')), 'orders')).toEqual({ text: 'View, Edit, 1 sensitive item · their own', words: 'View, Edit, 1 sensitive item', scope: 'Their own', wide: false })
    expect(areaCell(roleGrants(roleOf('admin')), 'orders')?.wide).toBe(false)
    expect(cellText(areaCell(roleGrants(roleOf('staff')), 'payroll'))).toBe('—')
  })
})

describe('a person’s access reads by area, with the role each comes from', () => {
  it('names the job role as the source when there is no second role', () => {
    const rows = areaAccess(uma())
    expect(rows.map((r) => r.label)).toEqual(['Orders', 'Quality'])
    expect(rows.every((r) => r.from.join() === 'Staff')).toBe(true)
    expect(heldRoles(uma())).toEqual({ job: 'Staff', second: null })
  })

  it('adds a second role with its end date, and the areas it brings', () => {
    expect(setSecondRole(OWNER, 'us', 'lead', '2026-08-30')).toBeNull()
    const rows = areaAccess(uma())
    const orders = must(rows.find((r) => r.area === 'orders'), 'orders')
    expect(orders.text).toBe('View, Edit, Export, 3 more, 1 sensitive item · their department')
    expect(orders.from).toEqual(['Staff', 'Lead until 08/30/2026'])
    expect(rows.find((r) => r.area === 'assignment')?.from).toEqual(['Lead until 08/30/2026'])
    expect(heldRoles(uma()).second).toEqual({ n: 'Lead', until: '2026-08-30' })
  })
})
