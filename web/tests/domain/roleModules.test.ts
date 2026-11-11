import { describe, expect, it } from 'vitest'
import { PERMISSIONS, type Permission } from '@/domain/auth/registry'
import { MODULES, POWERS, SENSITIVE, cellState, rowOfArea, setPerms, setSide, summarise } from '@/domain/auth/modules'
import { roleGrants, roleOf } from '@/domain/auth/permissions'
import { must } from './must'

const placed = (): Permission[] => [
  ...MODULES.flatMap((m) => m.rows.flatMap((r) => [...Object.values(r.cells).flat(), ...r.more])),
  ...SENSITIVE,
  ...POWERS,
]

describe('every permission has one place in the role editor', () => {
  it('places each permission exactly once', () => {
    const all = placed()
    expect(new Set(all).size).toBe(all.length)
    expect([...all].sort()).toEqual(Object.keys(PERMISSIONS).sort())
  })
})

describe('ticking the grid', () => {
  const orders = must(rowOfArea('orders'), 'orders')

  it('gives an action at the row scope and the view it needs', () => {
    const g = setPerms({}, ['orders.work', 'orders.move'], 'own')
    expect(g).toEqual({ 'orders.work': 'own', 'orders.move': 'own', 'orders.view': 'own' })
    expect(cellState(g, ['orders.work', 'orders.move'])).toBe('on')
  })

  it('gives an action that cannot be that narrow at its narrowest scope', () => {
    expect(setPerms({}, ['orders.create'], 'own')['orders.create']).toBe('company')
  })

  it('takes away what depends on a view when the view goes', () => {
    const g = setPerms(setPerms({}, ['orders.work'], 'own'), ['quality.rate'], 'own')
    expect(setPerms(g, ['orders.view'], null)).toEqual({})
  })

  it('moves every action in a row to a new scope, leaving the view alone', () => {
    const g = setSide(setPerms({ 'orders.view': 'company' }, ['orders.work', 'orders.cancel'], 'department'), orders, 'act', 'own')
    expect(g).toEqual({ 'orders.view': 'company', 'orders.work': 'own', 'orders.cancel': 'department' })
  })

  it('reads a role back as actions and whose records', () => {
    expect(summarise(roleGrants(roleOf('staff')), orders)).toEqual({ words: ['View', 'Edit'], more: 0, scope: 'own' })
    expect(summarise({}, orders)).toBeNull()
  })
})
