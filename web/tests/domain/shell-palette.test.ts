import { describe, expect, it } from 'vitest'
import { actionOf, paletteGroups, THEME } from '@/app/palette'
import { STAFF } from '@/data/people'
import type { Person } from '@/data/types'

const person = (id: string): Person => {
  const p = STAFF.find((s) => s.id === id)
  if (!p) throw new Error(`No seeded person "${id}"`)
  return p
}

const ADMIN = person('hw')
const LEAD = person('sk')
const STAFF_SEARCH = person('us')

const labels = (p: Person, q: string, heading: string) => paletteGroups(p, q).find((g) => g.heading === heading)?.items.map((i) => i.label) ?? []

describe('the command palette offers actions', () => {
  it('opens on the actions an admin may take, before the pages', () => {
    const groups = paletteGroups(ADMIN, '')
    expect(groups.map((g) => g.heading).slice(0, 2)).toEqual(['Actions', 'Pages'])
    expect(labels(ADMIN, '', 'Actions')).toEqual(expect.arrayContaining(['New order', 'Add lead', 'Add staff']))
  })

  it('offers each action only behind the permission its screen checks', () => {
    expect(labels(LEAD, '', 'Actions')).toContain('New order')
    expect(labels(LEAD, '', 'Actions')).not.toContain('Add lead')
    expect(labels(LEAD, '', 'Actions')).not.toContain('Add staff')
    expect(labels(STAFF_SEARCH, '', 'Actions')).not.toContain('New order')
    expect(labels(STAFF_SEARCH, '', 'Actions')).toContain('Apply for leave')
  })

  it('finds an action by what it does', () => {
    expect(labels(ADMIN, 'new ord', 'Actions')).toEqual(['New order'])
    expect(labels(STAFF_SEARCH, 'leave', 'Actions')).toEqual(['Apply for leave'])
  })

  it('turns a picked action into where it goes, or the theme switch', () => {
    expect(actionOf('/orders/new')).toBeUndefined()
    const pick = paletteGroups(ADMIN, 'new order').flatMap((g) => g.items).find((i) => i.label === 'New order')
    expect(actionOf(pick?.key ?? '')).toEqual({ to: '/orders/new' })
    expect(labels(STAFF_SEARCH, 'dark', 'Actions')).toEqual(['Switch light or dark theme'])
    expect(paletteGroups(STAFF_SEARCH, 'dark')[0]?.items[0]?.key).toBe(THEME)
  })
})
