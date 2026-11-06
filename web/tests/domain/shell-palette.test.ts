import { describe, expect, it } from 'vitest'
import { actionOf, paletteGroups, RESET_DEMO, THEME, type PaletteAccount } from '@/app/palette'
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

const labels = (p: Person, q: string, heading: string, account?: PaletteAccount) =>
  paletteGroups(p, q, account).find((g) => g.heading === heading)?.items.map((i) => i.label) ?? []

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

describe('the command palette finds settings and account actions', () => {
  const ACCOUNT = { server: true, resettable: true, switchable: true }

  it('finds the Company tabs and the setup checklist for someone who may open Company', () => {
    expect(labels(ADMIN, 'roles', 'Pages')).toContain('Roles')
    expect(labels(ADMIN, 'sla', 'Pages')).toEqual(['Turnaround & SLA'])
    expect(labels(ADMIN, 'turnaround', 'Pages')).toEqual(['Turnaround & SLA'])
    expect(labels(ADMIN, 'setup', 'Pages')).toEqual(['Setup checklist'])
    const roles = paletteGroups(ADMIN, 'roles').flatMap((g) => g.items).find((i) => i.label === 'Roles')
    expect(actionOf(roles?.key ?? '')).toEqual({ to: '/company', search: { tab: 'Roles' } })
  })

  it('keeps the Company tabs from someone the Company screen refuses', () => {
    expect(labels(LEAD, 'roles', 'Pages')).toEqual([])
    expect(labels(STAFF_SEARCH, 'setup', 'Pages')).toEqual([])
  })

  it('finds security, the demo reset and signing out, each only where the account menu offers it', () => {
    expect(labels(STAFF_SEARCH, 'security', 'Actions', ACCOUNT)).toEqual(['Sign-in and security'])
    expect(labels(STAFF_SEARCH, 'security', 'Actions')).toEqual([])
    expect(labels(STAFF_SEARCH, 'reset', 'Actions', ACCOUNT)).toEqual(['Reset demo data'])
    expect(labels(STAFF_SEARCH, 'sign out', 'Actions', ACCOUNT)).toEqual(['Sign out or switch person'])
    expect(labels(STAFF_SEARCH, 'sign out', 'Actions')).toEqual(['Sign out'])
    const out = paletteGroups(STAFF_SEARCH, 'sign out').flatMap((g) => g.items)[0]
    expect(actionOf(out?.key ?? '')).toEqual({ to: '/signin' })
    expect(paletteGroups(STAFF_SEARCH, 'reset', ACCOUNT)[0]?.items[0]?.key).toBe(RESET_DEMO)
  })

  it('keeps the blank palette to the everyday actions and pages', () => {
    expect(labels(ADMIN, '', 'Actions')).not.toContain('Sign out')
    expect(labels(ADMIN, '', 'Pages')).not.toContain('Roles')
  })
})
